// One email to Nil for each new comment (Resend, as the contact form in app/actions.ts).
import { Resend } from "resend";
import type { StoredComment } from "./comments-store";

let resend: Resend | null = null;

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

export function commentEmail(c: StoredComment, postTitle: string) {
  const link = `https://nilmamano.com/blog/${c.slug}#comment-${c.id}`;
  const who = c.author.name ? `${c.author.name} (@${c.author.login})` : `@${c.author.login}`;
  const kind = c.parentId ? "reply" : "comment";
  return {
    subject: `New ${kind} on "${postTitle}" by @${c.author.login}`.slice(0, 200),
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <p><strong>${escape(who)}</strong> wrote a ${kind} on <a href="${link}">${escape(postTitle)}</a>:</p>
        <div style="background: #f9f9f9; padding: 15px; border-radius: 5px; border-left: 4px solid #007cba; white-space: pre-wrap;">${escape(c.body)}</div>
        <p style="color: #666; font-size: 12px;">GitHub: <a href="https://github.com/${encodeURIComponent(c.author.login)}">github.com/${escape(c.author.login)}</a>. To delete it, sign in on the post as nmamano.</p>
      </div>
    `,
  };
}

// Fire and forget: a failed email does not fail the comment.
export function notifyNewComment(c: StoredComment, postTitle: string) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.CONTACT_EMAIL;
  if (!key || !to) {
    console.log(`[comments] new comment ${c.id} on ${c.slug} (no email: Resend is not set up)`);
    return;
  }
  const { subject, html } = commentEmail(c, postTitle);
  (resend ??= new Resend(key)).emails
    .send({ from: "onboarding@resend.dev", to, subject, html })
    .then(({ error }) => {
      if (error) console.error("[comments] email failed:", error.message);
    })
    .catch((e) => console.error("[comments] email failed:", e instanceof Error ? e.message : e));
}
