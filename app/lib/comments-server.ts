// The one comments API instance of the server process (it holds the rate limiters).
import { createCommentsApi } from "./comments-api";
import { authConfigFromEnv } from "./comments-auth";
import { notifyNewComment } from "./comments-notify";
import { COMMENTS_DB_PATH, openCommentStore, type CommentStore } from "./comments-store";
import { getAllPostSlugs, getPostBySlug } from "./blog";

let store: CommentStore | null = null;
let failedAt = 0;

// Opens the database on first use. If it cannot (no writable volume), comments
// answer 503 and the next try is a minute later; the pages are not affected.
function getStore(): CommentStore | null {
  if (store) return store;
  if (Date.now() - failedAt < 60_000) return null;
  try {
    store = openCommentStore(COMMENTS_DB_PATH);
  } catch (e) {
    failedAt = Date.now();
    console.error(`[comments] cannot open ${COMMENTS_DB_PATH}:`, e instanceof Error ? e.message : e);
  }
  return store;
}

export const commentsApi = createCommentsApi({
  store: getStore,
  postSlugs: getAllPostSlugs,
  auth: authConfigFromEnv(),
  // Self-hosted, req.url is the internal server (localhost:3000), so production uses
  // the public origin. It must match the GitHub OAuth app's callback URL.
  origin: (req) => (process.env.NODE_ENV === "production" ? "https://nilmamano.com" : new URL(req.url).origin),
  notify: (comment) => notifyNewComment(comment, getPostBySlug(comment.slug)?.title ?? comment.slug),
});
