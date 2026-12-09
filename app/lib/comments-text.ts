// Splits comment text into plain text and http(s) links. The UI renders each part as
// text or as an <a>, never as HTML.
export type TextPart = { text: string; href?: string };

const URL_RE = /https?:\/\/[^\s<>"'`]+/g;
// Punctuation that usually ends a sentence, not a URL.
const TRAILING = /[.,;:!?'")\]}*_]+$/;

export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    let url = m[0];
    // Keep a closing parenthesis that belongs to the URL, as in Wikipedia links.
    let trail = url.match(TRAILING)?.[0] ?? "";
    url = url.slice(0, url.length - trail.length);
    while (trail.startsWith(")") && (url.match(/\(/g)?.length ?? 0) > (url.match(/\)/g)?.length ?? 0)) {
      url += ")";
      trail = trail.slice(1);
    }
    let href: string | undefined;
    try {
      const parsed = new URL(url);
      if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname) href = parsed.href;
    } catch {}
    if (!href) continue;
    if (m.index! > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ text: url, href });
    last = m.index! + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

