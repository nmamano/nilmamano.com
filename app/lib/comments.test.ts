// Run: bun test app/lib
import { describe, expect, test } from "bun:test";
import { cleanBody, createCommentsApi, MAX_COMMENT_CHARS, PER_MINUTE, type CommentsResponse } from "./comments-api";
import { ADMIN_GITHUB_ID, SESSION_COOKIE, STATE_COOKIE, safeReturnTo, sign, verify, type AuthConfig } from "./comments-auth";
import { openCommentStore, type Author, type StoredComment } from "./comments-store";
import { splitLinks } from "./comments-text";

const auth: AuthConfig = { clientId: "cid", clientSecret: "csecret", secret: "test-secret", secure: true };
const alice: Author = { id: 1, login: "alice", name: "Alice", avatar: "https://avatars.githubusercontent.com/u/1?v=4" };
const bob: Author = { id: 2, login: "bob", name: null, avatar: null };
const nil: Author = { id: ADMIN_GITHUB_ID, login: "nmamano", name: "Nil Mamano", avatar: null };

function setup(fetchFn?: typeof fetch) {
  let time = 1_800_000_000_000;
  const store = openCommentStore(":memory:");
  const notified: StoredComment[] = [];
  const api = createCommentsApi({
    store: () => store,
    postSlugs: () => ["binary-search", "isomux"],
    auth,
    origin: () => "https://nilmamano.com",
    notify: (c) => notified.push(c),
    fetchFn,
    now: () => time,
  });
  const session = (a: Author) => `${SESSION_COOKIE}=${sign(auth.secret, "session", { ...a, exp: time + 60_000 })}`;
  const post = (body: unknown, who?: Author, headers: Record<string, string> = {}) =>
    api.create(
      new Request("https://nilmamano.com/api/comments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": "203.0.113.7",
          ...(who ? { Cookie: session(who) } : {}),
          ...headers,
        },
        body: JSON.stringify(body),
      })
    );
  const list = async (slug = "binary-search", who?: Author) =>
    (await api
      .list(new Request(`https://nilmamano.com/api/comments?slug=${slug}`, { headers: who ? { Cookie: session(who) } : {} }))
      .json()) as CommentsResponse;
  const del = (id: number | string, who?: Author) =>
    api.remove(
      new Request(`https://nilmamano.com/api/comments/${id}`, {
        method: "DELETE",
        headers: who ? { Cookie: session(who) } : {},
      }),
      String(id)
    );
  return { api, store, notified, post, list, del, tick: (ms: number) => (time += ms) };
}

describe("comments API", () => {
  test("anyone reads; only a signed-in reader posts, and Nil gets a notice", async () => {
    const t = setup();
    expect((await t.post({ slug: "binary-search", body: "hi" })).status).toBe(401);
    const res = await t.post({ slug: "binary-search", body: "  Nice post!\r\n\r\n\r\nThanks  " }, alice);
    expect(res.status).toBe(201);
    const view = await t.list();
    expect(view.viewer).toBeNull();
    expect(view.signIn).toBe(true);
    expect(view.comments).toHaveLength(1);
    expect(view.comments[0]).toMatchObject({ body: "Nice post!\n\nThanks", canDelete: false, author: { login: "alice", isAdmin: false } });
    expect(t.notified.map((c) => c.body)).toEqual(["Nice post!\n\nThanks"]);
    expect((await t.list("isomux")).comments).toHaveLength(0);
  });

  test("rejects unknown posts, empty or long text, forged cookies and cross-site writes", async () => {
    const t = setup();
    expect((await t.post({ slug: "nope", body: "hi" }, alice)).status).toBe(404);
    expect((await t.post({ slug: "binary-search", body: " \n " }, alice)).status).toBe(400);
    expect((await t.post({ slug: "binary-search", body: "x".repeat(MAX_COMMENT_CHARS + 1) }, alice)).status).toBe(400);
    expect((await t.post({ slug: "binary-search", body: "hi" }, undefined, { Cookie: `${SESSION_COOKIE}=e30.forged` })).status).toBe(401);
    expect((await t.post({ slug: "binary-search", body: "hi" }, alice, { "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    expect((await t.post({ slug: "binary-search", body: "hi" }, alice, { "Content-Type": "text/plain" })).status).toBe(415);
    expect(t.notified).toHaveLength(0);
  });

  test("one level of replies, under a comment of the same post", async () => {
    const t = setup();
    const { comment: top } = await (await t.post({ slug: "binary-search", body: "top" }, alice)).json();
    const reply = await t.post({ slug: "binary-search", body: "reply", parentId: top.id }, bob);
    expect(reply.status).toBe(201);
    const { comment: r } = await reply.json();
    expect(r.parentId).toBe(top.id);
    expect((await t.post({ slug: "binary-search", body: "deeper", parentId: r.id }, alice)).status).toBe(400);
    expect((await t.post({ slug: "isomux", body: "other post", parentId: top.id }, alice)).status).toBe(400);
    expect((await t.post({ slug: "binary-search", body: "bad", parentId: "1" }, alice)).status).toBe(400);
  });

  test("authors delete their own comments, Nil deletes any, others none", async () => {
    const t = setup();
    const { comment: a } = await (await t.post({ slug: "binary-search", body: "alice" }, alice)).json();
    const { comment: b } = await (await t.post({ slug: "binary-search", body: "bob" }, bob)).json();
    expect((await t.list("binary-search", alice)).comments.map((c) => c.canDelete)).toEqual([true, false]);
    expect((await t.list("binary-search", nil)).comments.map((c) => c.canDelete)).toEqual([true, true]);
    expect((await t.del(a.id)).status).toBe(401);
    expect((await t.del(a.id, bob)).status).toBe(403);
    expect((await t.del(a.id, alice)).status).toBe(200);
    expect((await t.del(a.id, alice)).status).toBe(404);
    expect((await t.del(b.id, nil)).status).toBe(200);
    expect((await t.del("1; drop", nil)).status).toBe(404);
    expect((await t.list()).comments).toHaveLength(0);
  });

  test("a deleted comment with replies stays as a placeholder without author or text", async () => {
    const t = setup();
    const { comment: top } = await (await t.post({ slug: "binary-search", body: "secret" }, alice)).json();
    await t.post({ slug: "binary-search", body: "reply", parentId: top.id }, bob);
    await t.del(top.id, alice);
    const [first, second] = (await t.list()).comments;
    expect(first).toMatchObject({ id: top.id, deleted: true, body: "", author: null, canDelete: false });
    expect(second.body).toBe("reply");
    expect((await t.post({ slug: "binary-search", body: "late", parentId: top.id }, bob)).status).toBe(400);
  });

  test(`rate limit: ${PER_MINUTE} a minute per account`, async () => {
    const t = setup();
    for (let i = 0; i < PER_MINUTE; i++) expect((await t.post({ slug: "binary-search", body: `c${i}` }, alice)).status).toBe(201);
    const limited = await t.post({ slug: "binary-search", body: "one more" }, alice);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    t.tick(61_000);
    expect((await t.post({ slug: "binary-search", body: "later" }, alice)).status).toBe(201);
  });

  test("GitHub sign-in: state cookie, code exchange, session cookie, safe return path", async () => {
    const calls: string[] = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      calls.push(String(url));
      if (String(url).includes("access_token")) {
        expect(JSON.parse(String(init?.body))).toMatchObject({ client_secret: "csecret", code: "abc" });
        return Response.json({ access_token: "tok" });
      }
      return Response.json({ id: 9, login: "carol", name: "", avatar_url: "https://evil.example/x.png" });
    }) as typeof fetch;
    const t = setup(fakeFetch);
    const login = t.api.login(new Request("https://nilmamano.com/api/comments/auth/login?returnTo=/blog/isomux"));
    expect(login.status).toBe(302);
    const to = new URL(login.headers.get("Location")!);
    expect(to.origin + to.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(to.searchParams.get("redirect_uri")).toBe("https://nilmamano.com/api/comments/auth/callback");
    const stateCookie = login.headers.get("Set-Cookie")!.split(";")[0];
    expect(stateCookie.startsWith(`${STATE_COOKIE}=`)).toBe(true);
    const state = to.searchParams.get("state")!;

    const bad = await t.api.callback(
      new Request(`https://nilmamano.com/api/comments/auth/callback?code=abc&state=wrong`, { headers: { Cookie: stateCookie } })
    );
    expect(bad.headers.get("Set-Cookie")).not.toContain(SESSION_COOKIE);
    expect(calls).toHaveLength(0);

    const ok = await t.api.callback(
      new Request(`https://nilmamano.com/api/comments/auth/callback?code=abc&state=${state}`, { headers: { Cookie: stateCookie } })
    );
    expect(ok.headers.get("Location")).toBe("https://nilmamano.com/blog/isomux#comments");
    const session = ok.headers.getSetCookie().find((c) => c.startsWith(SESSION_COOKIE))!;
    expect(session).toContain("HttpOnly");
    expect(session).toContain("Path=/api/comments");
    const value = verify<Author & { exp: number }>(auth.secret, "session", session.split(";")[0].split("=")[1], Date.now());
    // The access token is not kept; an avatar from another host is dropped.
    expect(value).toMatchObject({ id: 9, login: "carol", name: null, avatar: null });
    expect(JSON.stringify(value)).not.toContain("tok");
  });

  test("returns 503 when the database is missing and when sign-in is not set up", async () => {
    const api = createCommentsApi({ store: () => null, postSlugs: () => ["a"], auth: null, origin: () => "https://x" });
    expect(api.list(new Request("https://x/api/comments?slug=a")).status).toBe(503);
    expect(api.login(new Request("https://x/api/comments/auth/login")).status).toBe(503);
  });
});

describe("comment text", () => {
  test("cleanBody removes control and direction characters", () => {
    expect(cleanBody("a\u0000b\u202Ec\u200Bd")).toBe("abcd");
    expect(cleanBody("👨‍👩‍👧")).toBe("👨‍👩‍👧");
    expect(cleanBody(42)).toBeNull();
  });

  test("splitLinks finds http(s) links and leaves sentence punctuation out", () => {
    expect(splitLinks("See https://nilmamano.com/blog/isomux. Also (https://en.wikipedia.org/wiki/Foo_(bar)).")).toEqual([
      { text: "See " },
      { text: "https://nilmamano.com/blog/isomux", href: "https://nilmamano.com/blog/isomux" },
      { text: ". Also (" },
      { text: "https://en.wikipedia.org/wiki/Foo_(bar)", href: "https://en.wikipedia.org/wiki/Foo_(bar)" },
      { text: ")." },
    ]);
    expect(splitLinks("javascript:alert(1) <b>x</b>")).toEqual([{ text: "javascript:alert(1) <b>x</b>" }]);
  });

  test("safeReturnTo allows only a blog post path", () => {
    expect(safeReturnTo("/blog/isomux")).toBe("/blog/isomux");
    expect(safeReturnTo("https://evil.example")).toBe("/blog");
    expect(safeReturnTo("//evil.example")).toBe("/blog");
    expect(safeReturnTo(null)).toBe("/blog");
  });
});
