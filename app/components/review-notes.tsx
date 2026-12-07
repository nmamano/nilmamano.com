import fs from "fs";
import path from "path";
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import ReviewAnnotations from "./review-annotations";
import ReviewChanges, { type ChangedLine } from "./review-changes";
import { execFileSync } from "child_process";

// Dev-only review notes for Nil, shown above a post. The notes live in the
// gitignored ops-private/review-notes/<slug>.md, so they never ship, and this
// component renders nothing in production. <slug>.inline.md holds the notes
// placed inside the post: blocks that start with a line "@@ <target>" (see
// review-annotations.tsx for the target forms).
const NOTES_DIR = path.join(process.cwd(), "ops-private", "review-notes");

export function readReviewNotes(name: string): string | null {
  if (process.env.NODE_ENV === "production") return null;
  const file = path.join(NOTES_DIR, `${name}.md`);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
}

export default function ReviewNotes({ name }: { name: string }) {
  const notes = readReviewNotes(name);
  if (!notes) return null;
  return (
    <aside
      aria-label="Review notes (not part of the post)"
      className="not-prose mb-10 rounded-lg border-2 border-dashed border-amber-500 bg-amber-50 p-5 font-sans text-[15px] leading-relaxed text-amber-950 dark:bg-amber-950/40 dark:text-amber-100"
    >
      <div className="mb-3 flex items-center justify-between gap-3 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
        <span>Review notes - not part of the post (dev only)</span>
        <a href="/review" className="underline">
          All posts in review
        </a>
      </div>
      <div className="[&_a]:underline [&_code]:rounded [&_code]:bg-amber-100 [&_code]:px-1 dark:[&_code]:bg-amber-900 [&_h3]:mb-1 [&_h3]:mt-4 [&_h3]:font-bold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-6">
        <MDXRemote source={notes} options={{ mdxOptions: { remarkPlugins: [remarkGfm] } }} />
      </div>
    </aside>
  );
}

export function InlineReviewNotes({ name }: { name: string }) {
  const src = readReviewNotes(`${name}.inline`);
  if (!src) return null;
  const notes = src
    .split(/^@@ /m)
    .slice(1)
    .map((block) => {
      const nl = block.indexOf("\n");
      const target = block.slice(0, nl).trim();
      const body = block.slice(nl + 1).trim();
      return {
        target,
        content: <MDXRemote source={body} options={{ mdxOptions: { remarkPlugins: [remarkGfm] } }} />,
      };
    });
  return <ReviewAnnotations notes={notes} />;
}

// A dev-only button on every page that opens the review list, for when the
// site is open inside the office app page (which can only open the home page).
export function ReviewLink() {
  if (!readReviewNotes("_index")) return null;
  return (
    <a
      href="/review"
      className="fixed bottom-20 left-4 z-50 rounded-full border-2 border-dashed border-amber-500 bg-amber-50 px-3 py-1.5 font-sans text-xs font-bold uppercase tracking-wider text-amber-800 shadow dark:bg-amber-950 dark:text-amber-200"
    >
      Posts in review
    </a>
  );
}

// Dev-only highlight of what changed in a post in review since its last
// commit (the live version), so Nil reads only the new parts. A word diff of
// blog/<slug>.mdx against HEAD gives each changed line with its new words;
// the markdown syntax is stripped to the visible text, and review-changes.tsx
// finds that text in the page. Media files under public/blog/<slug>/ that are
// new or changed get an outline.
const START = "\uE000";
const END = "\uE001";

function visibleText(line: string): string | null {
  const t = line.replace(/[\uE000\uE001]/g, "").trim();
  // JSX blocks and their props (alt text, src) are not visible text.
  if (!t || /^(<|\/>|[A-Za-z]+=|import |export |```|---)/.test(t)) return null;
  // Front matter (title, excerpt, ...) is not in the post body.
  if (/^(title|date|excerpt|coverImage|categories|tags|hidden):/.test(t)) return null;
  let s = line;
  for (;;) {
    // A heading's text is all visible ("### 2. The ..." keeps its "2.").
    const heading = s.replace(/^([\s\uE000\uE001]*)#{1,6}(\uE001?)\s+/, "$1$2");
    if (heading !== s) {
      s = heading;
      break;
    }
    const next = s.replace(/^([\s\uE000\uE001]*)([-*+]\s+|\d+\.\s+|>\s?|\[\^[^\]]+\]:\s*)/, "$1");
    if (next === s) break;
    s = next;
  }
  return s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[\^[^\]]+\]/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/\*\*|__|\*|`/g, "")
    .replace(/(?<![\w])_([^_\n]+)_(?![\w])/g, "$1")
    .replace(/\\([\\`*_{}\[\]()#+\-.!$])/g, "$1");
}

// A word diff of a rewritten line keeps short common words ("the", "a") as
// unchanged, which leaves a new sentence in pieces. A gap of at most two words
// between changed parts joins them, and a line that is mostly changed is
// highlighted whole.
function mergeRanges(text: string, ranges: [number, number][]): [number, number][] {
  const changed = ranges.reduce((n, [a, b]) => n + text.slice(a, b).replace(/\s/g, "").length, 0);
  if (changed >= 0.6 * text.replace(/\s/g, "").length) return [[0, text.length]];
  const out: [number, number][] = [];
  for (const r of ranges) {
    const last = out[out.length - 1];
    const gap = last ? text.slice(last[1], r[0]).trim() : "";
    if (last && gap.split(/\s+/).length <= 2 && !/[.!?:;]/.test(gap)) last[1] = r[1];
    else out.push([...r]);
  }
  return out;
}

function changedLines(file: string): ChangedLine[] {
  let out: string;
  try {
    out = execFileSync("git", ["diff", "--word-diff=porcelain", "-U0", "HEAD", "--", file], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
  } catch {
    return [];
  }
  const lines: ChangedLine[] = [];
  let cur = "";
  let changed = false;
  const flush = () => {
    if (changed) {
      const text = visibleText(cur);
      if (text !== null) {
        let plain = "";
        const ranges: [number, number][] = [];
        let open = -1;
        for (const ch of text) {
          if (ch === START) open = plain.length;
          else if (ch === END) {
            if (open >= 0 && plain.length > open) ranges.push([open, plain.length]);
            open = -1;
          } else plain += ch;
        }
        if (ranges.length) lines.push({ text: plain, ranges: mergeRanges(plain, ranges) });
      }
    }
    cur = "";
    changed = false;
  };
  for (const l of out.split("\n")) {
    if (l.startsWith("@@")) flush();
    else if (l === "~") flush();
    else if (l.startsWith(" ")) cur += l.slice(1);
    else if (l.startsWith("+") && !l.startsWith("+++")) {
      cur += START + l.slice(1) + END;
      changed = true;
    } else if (l.startsWith("-") && !l.startsWith("---")) changed = true;
  }
  flush();
  return lines;
}

function changedMedia(slug: string): string[] {
  try {
    const out = execFileSync("git", ["status", "--porcelain", "-uall", "--", `public/blog/${slug}`], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    return out
      .split("\n")
      .filter(Boolean)
      .map((l) => l.slice(3).trim())
      .map((p) => "/" + p.replace(/^public\//, ""));
  } catch {
    return [];
  }
}

export function ChangedText({ name }: { name: string }) {
  if (process.env.NODE_ENV === "production") return null;
  const file = ["mdx", "md"].map((e) => `blog/${name}.${e}`).find((f) => fs.existsSync(f));
  if (!file) return null;
  const lines = changedLines(file);
  const media = changedMedia(name);
  if (!lines.length && !media.length) return null;
  return <ReviewChanges lines={lines} media={media} />;
}
