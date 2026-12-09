// GitHub sign-in for blog comments. The site keeps no session table: the session is
// a signed cookie that holds the reader's public GitHub identity. The GitHub access
// token is used once, to read that identity, and is not kept.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Author } from "./comments-store";

// Nil (github.com/nmamano). The numeric id does not change when a login is renamed.
export const ADMIN_GITHUB_ID = 3745260;

export const SESSION_COOKIE = "nm_comments_session";
export const STATE_COOKIE = "nm_comments_oauth";
// Cookies go only to the comments API, not to pages (which Cloudflare caches).
export const SESSION_PATH = "/api/comments";
export const STATE_PATH = "/api/comments/auth";
export const SESSION_DAYS = 30;
const STATE_MINUTES = 10;

export type Session = Author & { exp: number };

export type AuthConfig = {
  clientId: string;
  clientSecret: string;
  secret: string;
  secure: boolean; // the Secure cookie flag (production)
};

// Returns null when sign-in is not set up. The dev server has no GitHub app; it
// gets a fixed session secret so a test cookie can be signed by hand.
export function authConfigFromEnv(env = process.env): AuthConfig | null {
  const production = env.NODE_ENV === "production";
  const secret = env.COMMENTS_SESSION_SECRET || (production ? "" : "dev-only-comments-secret");
  if (!secret) return null;
  return {
    clientId: env.GITHUB_CLIENT_ID ?? "",
    clientSecret: env.GITHUB_CLIENT_SECRET ?? "",
    secret,
    secure: production,
  };
}

export const canSignIn = (c: AuthConfig | null): c is AuthConfig => !!(c && c.clientId && c.clientSecret);

const b64 = (s: string) => Buffer.from(s).toString("base64url");
const mac = (secret: string, purpose: string, data: string) =>
  createHmac("sha256", secret).update(`${purpose}.${data}`).digest("base64url");

export function sign(secret: string, purpose: string, value: object): string {
  const data = b64(JSON.stringify(value));
  return `${data}.${mac(secret, purpose, data)}`;
}

export function verify<T extends { exp: number }>(secret: string, purpose: string, token: string | undefined, now: number): T | null {
  if (!token) return null;
  const [data, sig, extra] = token.split(".");
  if (!data || !sig || extra !== undefined) return null;
  const want = Buffer.from(mac(secret, purpose, data));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const value = JSON.parse(Buffer.from(data, "base64url").toString());
    return value && typeof value.exp === "number" && value.exp > now ? (value as T) : null;
  } catch {
    return null;
  }
}

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of req.headers.get("cookie")?.split(";") ?? []) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

export function cookie(name: string, value: string, opts: { path: string; maxAge: number; secure: boolean }) {
  return [
    `${name}=${value}`,
    `Path=${opts.path}`,
    `Max-Age=${opts.maxAge}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(opts.secure ? ["Secure"] : []),
  ].join("; ");
}

export const readSession = (c: AuthConfig | null, req: Request, now: number): Session | null =>
  c ? verify<Session>(c.secret, "session", readCookie(req, SESSION_COOKIE), now) : null;

export function sessionCookie(c: AuthConfig, author: Author, now: number) {
  const exp = now + SESSION_DAYS * 86_400_000;
  return cookie(SESSION_COOKIE, sign(c.secret, "session", { ...author, exp }), {
    path: SESSION_PATH,
    maxAge: SESSION_DAYS * 86_400,
    secure: c.secure,
  });
}

export const clearSessionCookie = (c: AuthConfig) =>
  cookie(SESSION_COOKIE, "", { path: SESSION_PATH, maxAge: 0, secure: c.secure });

// Only a blog post path, so the sign-in cannot redirect anywhere else.
export function safeReturnTo(value: string | null): string {
  return value && /^\/blog\/[a-z0-9-]+$/.test(value) ? value : "/blog";
}

export type OAuthState = { state: string; returnTo: string; exp: number };

export function startSignIn(c: AuthConfig, redirectUri: string, returnTo: string, now: number) {
  const state = randomBytes(16).toString("base64url");
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", c.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", "true");
  // No scope: the app reads only the public profile.
  const value = sign(c.secret, "oauth", { state, returnTo, exp: now + STATE_MINUTES * 60_000 });
  return {
    location: url.toString(),
    cookie: cookie(STATE_COOKIE, value, { path: STATE_PATH, maxAge: STATE_MINUTES * 60, secure: c.secure }),
  };
}

export const clearStateCookie = (c: AuthConfig) =>
  cookie(STATE_COOKIE, "", { path: STATE_PATH, maxAge: 0, secure: c.secure });

// Exchanges the code for a token, reads the GitHub user, and forgets the token.
// Both hosts (github.com, api.github.com) are on the egress allowlist in production.
export async function fetchGitHubUser(
  c: AuthConfig,
  code: string,
  redirectUri: string,
  fetchFn: typeof fetch = fetch
): Promise<Author | null> {
  const tokenRes = await fetchFn("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: c.clientId, client_secret: c.clientSecret, code, redirect_uri: redirectUri }),
    signal: AbortSignal.timeout(10_000),
  });
  const token = tokenRes.ok ? ((await tokenRes.json()) as { access_token?: string }).access_token : undefined;
  if (!token) return null;
  const userRes = await fetchFn("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "nilmamano.com-comments",
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!userRes.ok) return null;
  const u = (await userRes.json()) as { id?: unknown; login?: unknown; name?: unknown; avatar_url?: unknown };
  if (typeof u.id !== "number" || typeof u.login !== "string") return null;
  const avatar = typeof u.avatar_url === "string" && u.avatar_url.startsWith("https://avatars.githubusercontent.com/")
    ? u.avatar_url
    : null;
  return {
    id: u.id,
    login: u.login,
    name: typeof u.name === "string" && u.name.trim() ? u.name.trim().slice(0, 100) : null,
    avatar,
  };
}
