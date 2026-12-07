"use client";

import { useEffect } from "react";

// Dev-only "what changed" highlighter for a post in review (see ChangedText in
// review-notes.tsx). Each line is the visible text of one changed source line,
// with the ranges that differ from the committed version. The component finds
// the line in the rendered post and marks those ranges with the CSS Custom
// Highlight API, so the post's DOM stays as it is. Media whose file changed
// get an outline.
export type ChangedLine = { text: string; ranges: [number, number][] };

const HIGHLIGHT = "review-changed";
const BLOCKS = "p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th, figcaption, pre, dt, dd";

const canon = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

// The post's visible text, whitespace collapsed, with the text node and offset
// of each character. A NUL separates blocks, so no match spans two blocks.
function indexText(root: Element) {
  let text = "";
  const at: ({ node: Text; offset: number } | null)[] = [];
  let block: Element | null = null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const el = n.parentElement;
      // Skip review notes and footnote reference numbers (stripped in the source text).
      if (!el || el.closest("aside, sup, script, style")) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const b = n.parentElement!.closest(BLOCKS);
    if (b !== block) {
      text += "\0";
      at.push(null);
      block = b;
    }
    const s = canon(n.data);
    for (let i = 0; i < s.length; i++) {
      const ws = /\s/.test(s[i]);
      if (ws && (text.endsWith(" ") || text.endsWith("\0") || text === "")) continue;
      text += ws ? " " : s[i];
      at.push({ node: n, offset: i });
    }
  }
  return { text, at };
}

// Collapse whitespace in the source line and move the ranges with it.
function normalizeLine(line: ChangedLine) {
  const src = canon(line.text);
  let text = "";
  const map: number[] = [];
  for (let i = 0; i < src.length; i++) {
    const ws = /\s/.test(src[i]);
    if (ws && (text.endsWith(" ") || text === "")) {
      map.push(text.length);
      continue;
    }
    map.push(text.length);
    text += ws ? " " : src[i];
  }
  map.push(text.length);
  const trimmed = text.trimEnd();
  const ranges = line.ranges
    .map(([a, b]) => [map[a], Math.min(map[b], trimmed.length)] as [number, number])
    .filter(([a, b]) => b > a);
  return { text: trimmed, ranges };
}

export default function ReviewChanges({ lines, media }: { lines: ChangedLine[]; media: string[] }) {

  useEffect(() => {
    const root = document.querySelector("article");
    if (!root) return;
    const { text, at } = indexText(root);
    const marks: { s: number; e: number }[] = [];
    const lost: string[] = [];
    const used = new Set<number>();
    for (const raw of lines) {
      const line = normalizeLine(raw);
      if (!line.text.trim() || line.ranges.length === 0) continue;
      let start = text.indexOf(line.text);
      while (start >= 0 && used.has(start)) start = text.indexOf(line.text, start + 1);
      const push = (s: number, e: number) => {
        while (s <= e && (text[s] === " " || !at[s])) s++;
        while (e >= s && (text[e] === " " || !at[e])) e--;
        if (s <= e) marks.push({ s, e });
      };
      if (start >= 0) {
        used.add(start);
        for (const [a, b] of line.ranges) push(start + a, start + b - 1);
        continue;
      }
      // The line renders differently (markup the source strip missed): find
      // each changed part on its own instead.
      for (const [a, b] of line.ranges) {
        const part = line.text.slice(a, b).trim();
        if (part.length < 12) continue;
        const at0 = text.indexOf(part);
        if (at0 >= 0) push(at0, at0 + part.length - 1);
        else lost.push(part.slice(0, 60));
      }
    }

    // Sections: each h2 or h3 up to the next h2 or h3 (an h2 also as a whole,
    // up to the next h2). A section whose text is mostly changed gets one note
    // above its heading instead of highlights all over it.
    const heads = Array.from(root.querySelectorAll("h2, h3")).filter((h) => !h.closest("aside"));
    const startOf = new Map<Element, number>();
    at.forEach((p, i) => {
      if (!p) return;
      const h = p.node.parentElement?.closest("h2, h3");
      if (h && !startOf.has(h)) startOf.set(h, i);
    });
    const spans: { head: Element; s: number; e: number; level: number }[] = [];
    heads.forEach((h, i) => {
      const s = startOf.get(h);
      if (s === undefined) return;
      const level = h.tagName === "H2" ? 2 : 3;
      const next = heads.slice(i + 1).find((o) => (level === 2 ? o.tagName === "H2" : true));
      const e = next ? (startOf.get(next) ?? text.length) : text.length;
      spans.push({ head: h, s, e, level });
    });
    // The intro, before the first heading, counts as a section too.
    const body = root.querySelector(".markdown-content");
    const firstEl = body?.firstElementChild;
    const firstHead = spans[0];
    if (firstEl && firstHead && firstEl !== firstHead.head) {
      let s0 = 0;
      at.forEach((p, i) => {
        if (s0 === 0 && p && body!.contains(p.node)) s0 = i;
      });
      spans.unshift({ head: firstEl, s: s0, e: firstHead.s, level: 2 });
    }
    const solid = (s: number, e: number) => text.slice(s, e).replace(/[\s\0]/g, "").length;
    const changedIn = (s: number, e: number) =>
      marks.reduce((n, m) => n + solid(Math.max(m.s, s), Math.min(m.e + 1, e)), 0);
    const rewritten: { head: Element; s: number; e: number }[] = [];
    for (const sp of [...spans.filter((x) => x.level === 2), ...spans.filter((x) => x.level === 3)]) {
      if (rewritten.some((r) => sp.s >= r.s && sp.e <= r.e)) continue;
      const total = solid(sp.s, sp.e);
      if (total > 0 && changedIn(sp.s, sp.e) >= 0.4 * total) rewritten.push(sp);
    }
    const inRewritten = (i: number) => rewritten.some((r) => i >= r.s && i < r.e);
    const elInRewritten = (el: Element) =>
      rewritten.some((r) => {
        const next = spans.find((x) => x.s === r.e)?.head;
        const after = r.head.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING;
        const before = !next || next.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING;
        return after && before;
      });

    const found: Range[] = [];
    for (const m of marks) {
      if (inRewritten(m.s)) continue;
      const r = document.createRange();
      r.setStart(at[m.s]!.node, at[m.s]!.offset);
      r.setEnd(at[m.e]!.node, at[m.e]!.offset + 1);
      found.push(r);
    }
    const notes: Element[] = [];
    for (const r of rewritten) {
      const note = document.createElement("div");
      note.className = "review-rewritten not-prose";
      note.textContent = "Review note: this section is largely rewritten since the live version. Read all of it.";
      r.head.parentElement?.insertBefore(note, r.head);
      notes.push(note);
    }
    const outlined: Element[] = [];
    for (const file of media) {
      root.querySelectorAll("img, video, source").forEach((el) => {
        const src = el.getAttribute("src") ?? "";
        if (!src.includes(file)) return;
        const box = el.tagName === "SOURCE" ? el.parentElement! : el;
        if (elInRewritten(box)) return;
        box.classList.add("review-changed-media");
        outlined.push(box);
      });
    }
    const highlights = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
    const H = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    if (highlights && H) highlights.set(HIGHLIGHT, new H(...found));
    if (lost.length) console.warn("Review changes not found in the page:", lost);
    return () => {
      highlights?.delete(HIGHLIGHT);
      outlined.forEach((el) => el.classList.remove("review-changed-media"));
      notes.forEach((n) => n.remove());
    };
  }, [lines, media]);

  return (
    <>
      <style>{`::highlight(${HIGHLIGHT}){background-color:rgba(250,204,21,.16)}.review-changed-media{outline:3px solid rgba(250,204,21,.85);outline-offset:4px;border-radius:6px}.review-rewritten{margin:2.5rem 0 -1rem;padding:.4rem .75rem;border-left:4px solid #f59e0b;border-radius:4px;background:rgba(250,204,21,.18);font:600 14px/1.4 ui-sans-serif,system-ui,sans-serif;color:#92400e}.dark .review-rewritten{color:#fcd34d}`}</style>
      <div className="not-prose -mt-6 mb-10 font-sans text-sm text-amber-900 dark:text-amber-200">
        <span className="rounded px-1" style={{ backgroundColor: "rgba(250,204,21,.16)" }}>
          Highlighted
        </span>{" "}
        = changed since the live version

      </div>
    </>
  );
}
