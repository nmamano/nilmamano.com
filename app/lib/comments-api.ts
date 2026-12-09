// Request handling for blog comments. The route files in app/api/comments/ are thin
// wrappers around these handlers, so comments.test.ts can drive them with plain Requests.
import { clientIp, createLimiter, readBody } from "./chat-guard";
import type { CommentStore, StoredComment } from "./comments-store";
import {
  ADMIN_GITHUB_ID,
  type AuthConfig,
  type OAuthState,
  STATE_COOKIE,
  canSignIn,
  clearSessionCookie,
  clearStateCookie,
  fetchGitHubUser,
  readCookie,
  readSession,
  safeReturnTo,
  sessionCookie,
  startSignIn,
  verify,
} from "./comments-auth";

export const MAX_COMMENT_CHARS = 2_000;
const MAX_BODY_BYTES = 16_384;
// New comments: per GitHub account and per address, and for the whole site (this
// also caps the notification emails).
export const PER_MINUTE = 3;
export const PER_HOUR = 20;
const SITE_PER_MINUTE = 20;
const SITE_PER_HOUR = 100;

export type PublicComment = {
  id: number;
  parentId: number | null;
  author: { login: string; name: string | null; avatar: string | null; isAdmin: boolean } | null;
  body: string;
  createdAt: number;
  deleted: boolean;
  canDelete: boolean;
};

export type CommentsResponse = {
  comments: PublicComment[];
  viewer: { login: string; name: string | null; avatar: string | null; isAdmin: boolean } | null;
  signIn: boolean;
};

// Plain text only. Keeps line breaks and tabs, removes other control characters,
// and allows at most one empty line in a row. Returns null for empty or too long text.
export function cleanBody(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text && text.length <= MAX_COMMENT_CHARS ? text : null;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
const fail = (status: number, error: string, headers: Record<string, string> = {}) => json(status, { error }, headers);

function redirect(location: string, cookies: string[]) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

// Sec-Fetch-Site is sent by every current browser. The session cookie is SameSite=Lax
// too, so this is a second check against cross-site writes.
const crossSite = (req: Request) => req.headers.get("sec-fetch-site") === "cross-site";

export type CommentsApiOptions = {
  // Null when the database cannot be opened (for example, the volume is missing).
  store: () => CommentStore | null;
  postSlugs: () => string[];
  auth: AuthConfig | null;
  // The public origin of the site, for the OAuth redirect URI and redirects.
  origin: (req: Request) => string;
  notify?: (comment: StoredComment) => void;
  fetchFn?: typeof fetch;
  now?: () => number;
};

export function createCommentsApi(o: CommentsApiOptions) {
  const now = o.now ?? Date.now;
  const perUser = createLimiter(now, PER_MINUTE, PER_HOUR);
  const perIp = createLimiter(now, PER_MINUTE, PER_HOUR);
  const site = createLimiter(now, SITE_PER_MINUTE, SITE_PER_HOUR);
  const callbackUri = (req: Request) => `${o.origin(req)}/api/comments/auth/callback`;
  const unavailable = () => fail(503, "Comments are not available right now.");

  const toPublic = (c: StoredComment, viewerId: number | null): PublicComment => ({
    id: c.id,
    parentId: c.parentId,
    author: c.deleted
      ? null
      : { login: c.author.login, name: c.author.name, avatar: c.author.avatar, isAdmin: c.author.id === ADMIN_GITHUB_ID },
    body: c.body,
    createdAt: c.createdAt,
    deleted: c.deleted,
    canDelete: !c.deleted && viewerId !== null && (viewerId === c.author.id || viewerId === ADMIN_GITHUB_ID),
  });

  return {
    // GET /api/comments?slug=...
    list(req: Request): Response {
      const slug = new URL(req.url).searchParams.get("slug") ?? "";
      if (!o.postSlugs().includes(slug)) return fail(404, "Blog post not found.");
      const store = o.store();
      if (!store) return unavailable();
      const session = readSession(o.auth, req, now());
      const all = store.list(slug);
      // A deleted comment stays only as the parent of replies that are still there.
      const liveParents = new Set(all.filter((c) => c.parentId !== null && !c.deleted).map((c) => c.parentId));
      const comments = all
        .filter((c) => !c.deleted || liveParents.has(c.id))
        .map((c) => toPublic(c, session?.id ?? null));
      const body: CommentsResponse = {
        comments,
        viewer: session
          ? { login: session.login, name: session.name, avatar: session.avatar, isAdmin: session.id === ADMIN_GITHUB_ID }
          : null,
        signIn: canSignIn(o.auth),
      };
      return json(200, body);
    },

    // POST /api/comments  {slug, body, parentId?}
    async create(req: Request): Promise<Response> {
      if (crossSite(req)) return fail(403, "Cross-site request refused.");
      if (!req.headers.get("content-type")?.startsWith("application/json")) return fail(415, "Send JSON.");
      const session = readSession(o.auth, req, now());
      if (!session) return fail(401, "Sign in with GitHub to comment.");
      let input: Record<string, unknown>;
      try {
        const parsed = await readBody(req, MAX_BODY_BYTES);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new SyntaxError();
        input = parsed as Record<string, unknown>;
      } catch (e) {
        return fail(e instanceof RangeError ? 413 : 400, "The comment is invalid or too long.");
      }
      const slug = input.slug;
      if (typeof slug !== "string" || !o.postSlugs().includes(slug)) return fail(404, "Blog post not found.");
      const text = cleanBody(input.body);
      if (!text) return fail(400, `Write between 1 and ${MAX_COMMENT_CHARS.toLocaleString("en-US")} characters.`);
      const store = o.store();
      if (!store) return unavailable();
      let parentId: number | null = null;
      if (input.parentId !== undefined && input.parentId !== null) {
        const parent = typeof input.parentId === "number" ? store.get(input.parentId) : null;
        // One level of replies: a reply goes under a top-level comment of the same post.
        if (!parent || parent.slug !== slug || parent.parentId !== null || parent.deleted) {
          return fail(400, "That comment does not take replies.");
        }
        parentId = parent.id;
      }
      const retry = perUser(`gh:${session.id}`) || perIp(clientIp(req)) || site("site");
      if (retry) {
        return fail(429, `Too many comments. Try again in ${retry} seconds.`, { "Retry-After": String(retry) });
      }
      const { exp: _exp, ...author } = session;
      const comment = store.add({ slug, parentId, author, body: text, now: now() });
      try {
        o.notify?.(comment);
      } catch (e) {
        console.error("[comments] notify failed:", e instanceof Error ? e.message : e);
      }
      return json(201, { comment: toPublic(comment, session.id) });
    },

    // DELETE /api/comments/:id
    remove(req: Request, idParam: string): Response {
      if (crossSite(req)) return fail(403, "Cross-site request refused.");
      const session = readSession(o.auth, req, now());
      if (!session) return fail(401, "Sign in with GitHub first.");
      const store = o.store();
      if (!store) return unavailable();
      const id = /^\d{1,12}$/.test(idParam) ? Number(idParam) : NaN;
      const comment = Number.isSafeInteger(id) ? store.get(id) : null;
      if (!comment || comment.deleted) return fail(404, "Comment not found.");
      if (session.id !== comment.author.id && session.id !== ADMIN_GITHUB_ID) {
        return fail(403, "You can delete only your own comments.");
      }
      store.remove(comment.id, now());
      return json(200, { ok: true });
    },

    // GET /api/comments/auth/login?returnTo=/blog/<slug>
    login(req: Request): Response {
      if (!canSignIn(o.auth)) return fail(503, "Sign-in is not set up.");
      const returnTo = safeReturnTo(new URL(req.url).searchParams.get("returnTo"));
      const start = startSignIn(o.auth, callbackUri(req), returnTo, now());
      return redirect(start.location, [start.cookie]);
    },

    // GET /api/comments/auth/callback?code=...&state=...
    async callback(req: Request): Promise<Response> {
      if (!canSignIn(o.auth)) return fail(503, "Sign-in is not set up.");
      const auth = o.auth;
      const params = new URL(req.url).searchParams;
      const saved = verify<OAuthState>(auth.secret, "oauth", readCookie(req, STATE_COOKIE), now());
      const returnTo = `${o.origin(req)}${saved?.returnTo ?? "/blog"}#comments`;
      const code = params.get("code");
      if (!saved || !code || params.get("state") !== saved.state) {
        return redirect(returnTo, [clearStateCookie(auth)]);
      }
      let author = null;
      try {
        author = await fetchGitHubUser(auth, code, callbackUri(req), o.fetchFn);
      } catch (e) {
        console.error("[comments] GitHub sign-in failed:", e instanceof Error ? e.message : e);
      }
      const cookies = [clearStateCookie(auth)];
      if (author) cookies.push(sessionCookie(auth, author, now()));
      return redirect(returnTo, cookies);
    },

    // POST /api/comments/auth/logout
    logout(req: Request): Response {
      if (crossSite(req)) return fail(403, "Cross-site request refused.");
      if (!o.auth) return json(200, { ok: true });
      return json(200, { ok: true }, { "Set-Cookie": clearSessionCookie(o.auth) });
    },
  };
}
