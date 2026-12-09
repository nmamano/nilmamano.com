"use client";

// The comment section at the end of a blog post. Pages are cached at the edge, so
// the comments load in the browser from /api/comments (never cached).
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FaGithub } from "@/components/site-icons-fa6";
import { splitLinks } from "@/app/lib/comments-text";
import type { CommentsResponse, PublicComment } from "@/app/lib/comments-api";

const MAX_CHARS = 2_000; // MAX_COMMENT_CHARS in app/lib/comments-api.ts

type Viewer = CommentsResponse["viewer"];

const formatDate = (ms: number) =>
  new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

async function errorText(res: Response) {
  try {
    const body = await res.json();
    if (typeof body?.error === "string") return body.error;
  } catch {}
  return "Something went wrong. Please try again.";
}

function Avatar({ src, login, size = 36 }: { src: string | null; login: string; size?: number }) {
  if (!src) {
    return (
      <div
        aria-hidden
        className="shrink-0 rounded-full bg-muted flex items-center justify-center text-sm font-medium text-muted-foreground"
        style={{ width: size, height: size }}
      >
        {login.slice(0, 1).toUpperCase()}
      </div>
    );
  }
  const url = new URL(src);
  url.searchParams.set("s", String(size * 2));
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url.toString()}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className="shrink-0 rounded-full bg-muted"
      style={{ width: size, height: size }}
    />
  );
}

function CommentText({ text }: { text: string }) {
  return (
    <p className="whitespace-pre-wrap break-words text-[0.95rem] leading-relaxed">
      {splitLinks(text).map((part, i) =>
        part.href ? (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="nofollow ugc noopener noreferrer"
            className="text-primary underline underline-offset-4 break-all"
          >
            {part.text}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        )
      )}
    </p>
  );
}

function CommentForm({
  slug,
  parentId,
  placeholder,
  autoFocus,
  onPosted,
  onCancel,
}: {
  slug: string;
  parentId: number | null;
  placeholder: string;
  autoFocus?: boolean;
  onPosted: (c: PublicComment) => void;
  onCancel?: () => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const length = text.trim().length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!length || length > MAX_CHARS || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, body: text, parentId }),
      });
      if (!res.ok) {
        setError(await errorText(res));
        return;
      }
      const { comment } = await res.json();
      setText("");
      onPosted(comment);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2">
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        rows={parentId ? 3 : 4}
        maxLength={MAX_CHARS + 200}
        className="resize-y"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`text-xs ${length > MAX_CHARS ? "text-red-600 dark:text-red-400" : "text-muted-foreground"}`}>
          {length > MAX_CHARS * 0.8 ? `${length.toLocaleString("en-US")} / ${MAX_CHARS.toLocaleString("en-US")}` : "Plain text. Links work."}
        </span>
        <div className="flex gap-2">
          {onCancel && (
            <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
          )}
          <Button type="submit" size="sm" disabled={busy || !length || length > MAX_CHARS}>
            {busy ? "Posting..." : parentId ? "Reply" : "Post comment"}
          </Button>
        </div>
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}

function CommentItem({
  comment,
  reply,
  onReply,
  onDelete,
}: {
  comment: PublicComment;
  reply?: boolean;
  onReply?: () => void;
  onDelete: (c: PublicComment) => void;
}) {
  const a = comment.author;
  return (
    <div id={`comment-${comment.id}`} className="flex gap-3 scroll-mt-24">
      {a ? <Avatar src={a.avatar} login={a.login} size={reply ? 28 : 36} /> : <div className="shrink-0" style={{ width: reply ? 28 : 36 }} />}
      <div className="min-w-0 flex-1">
        {comment.deleted || !a ? (
          <p className="text-sm italic text-muted-foreground py-1">This comment was deleted.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
              <a
                href={`https://github.com/${a.login}`}
                target="_blank"
                rel="nofollow noopener noreferrer"
                className="font-semibold hover:underline underline-offset-4"
              >
                {a.name ?? a.login}
              </a>
              {a.name && <span className="text-muted-foreground">@{a.login}</span>}
              {a.isAdmin && (
                <span className="rounded-full border border-gray-300 dark:border-gray-600 px-2 text-xs text-muted-foreground">
                  Author
                </span>
              )}
              <a href={`#comment-${comment.id}`} className="text-muted-foreground hover:underline underline-offset-4">
                <time dateTime={new Date(comment.createdAt).toISOString()} title={new Date(comment.createdAt).toLocaleString()}>
                  {formatDate(comment.createdAt)}
                </time>
              </a>
            </div>
            <div className="mt-1">
              <CommentText text={comment.body} />
            </div>
            {(onReply || comment.canDelete) && (
              <div className="mt-1 flex gap-4 text-sm text-muted-foreground">
                {onReply && (
                  <button type="button" onClick={onReply} className="hover:text-foreground hover:underline underline-offset-4">
                    Reply
                  </button>
                )}
                {comment.canDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(comment)}
                    className="hover:text-red-600 dark:hover:text-red-400 hover:underline underline-offset-4"
                  >
                    Delete
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function BlogComments({ slug }: { slug: string }) {
  const [comments, setComments] = useState<PublicComment[]>([]);
  const [viewer, setViewer] = useState<Viewer>(null);
  const [signIn, setSignIn] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/comments?slug=${encodeURIComponent(slug)}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data: CommentsResponse = await res.json();
      setComments(data.comments);
      setViewer(data.viewer);
      setSignIn(data.signIn);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [slug]);

  useEffect(() => {
    load();
  }, [load]);

  // The page scrolled before the comments loaded: scroll to #comments or #comment-<id> now.
  useEffect(() => {
    if (status !== "ready" || !location.hash.startsWith("#comment")) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [status]);

  const remove = async (c: PublicComment) => {
    if (!confirm("Delete this comment?")) return;
    setError("");
    const res = await fetch(`/api/comments/${c.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      setError(res ? await errorText(res) : "Something went wrong. Please try again.");
      return;
    }
    load();
  };

  const signOut = async () => {
    await fetch("/api/comments/auth/logout", { method: "POST" }).catch(() => null);
    load();
  };

  const added = (c: PublicComment) => {
    setComments((list) => [...list, c]);
    setReplyTo(null);
  };

  const top = comments.filter((c) => c.parentId === null);
  const repliesOf = (id: number) => comments.filter((c) => c.parentId === id);
  const count = comments.filter((c) => !c.deleted).length;
  const signInHref = `/api/comments/auth/login?returnTo=${encodeURIComponent(`/blog/${slug}`)}`;

  return (
    <section id="comments" aria-labelledby="comments-title" className="mt-12 scroll-mt-24">
      <h2 id="comments-title" className="text-2xl font-semibold tracking-tight mb-6">
        Comments{status === "ready" && count > 0 && <span className="text-muted-foreground font-normal"> ({count})</span>}
      </h2>

      {status === "loading" && <p className="text-sm text-muted-foreground">Loading comments...</p>}
      {status === "error" && (
        <p className="text-sm text-muted-foreground">Comments are not available right now. Please try again later.</p>
      )}

      {status === "ready" && (
        <>
          <div className="mb-8">
            {viewer ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <Avatar src={viewer.avatar} login={viewer.login} size={24} />
                  <span>
                    Commenting as <span className="font-medium text-foreground">@{viewer.login}</span>
                  </span>
                  <button type="button" onClick={signOut} className="ml-auto hover:text-foreground hover:underline underline-offset-4">
                    Sign out
                  </button>
                </div>
                <CommentForm slug={slug} parentId={null} placeholder="Write a comment" onPosted={added} />
              </div>
            ) : signIn ? (
              <Button asChild variant="outline">
                <a href={signInHref}>
                  <FaGithub />
                  Sign in with GitHub to comment
                </a>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">Sign-in is not available right now.</p>
            )}
          </div>

          {error && <p className="mb-4 text-sm text-red-600 dark:text-red-400">{error}</p>}

          {top.length === 0 ? (
            <p className="text-sm text-muted-foreground">No comments yet.</p>
          ) : (
            <ol className="space-y-6">
              {top.map((c) => {
                const replies = repliesOf(c.id);
                return (
                  <li key={c.id} className="space-y-4">
                    <CommentItem
                      comment={c}
                      onReply={viewer && !c.deleted ? () => setReplyTo(replyTo === c.id ? null : c.id) : undefined}
                      onDelete={remove}
                    />
                    {(replies.length > 0 || replyTo === c.id) && (
                      <ol className="ml-[18px] space-y-4 border-l-2 border-gray-200 dark:border-gray-700 pl-4 sm:pl-6">
                        {replies.map((r) => (
                          <li key={r.id}>
                            <CommentItem comment={r} reply onDelete={remove} />
                          </li>
                        ))}
                        {replyTo === c.id && (
                          <li>
                            <CommentForm
                              slug={slug}
                              parentId={c.id}
                              placeholder={`Reply to ${c.author?.name ?? c.author?.login ?? "this comment"}`}
                              autoFocus
                              onPosted={added}
                              onCancel={() => setReplyTo(null)}
                            />
                          </li>
                        )}
                      </ol>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
