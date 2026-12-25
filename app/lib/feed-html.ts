// Full post HTML for the RSS feed (<content:encoded>), which Substack's importer reads.
// Route handlers cannot use react-dom/server, so this renders the MDX source with
// unified: remark-mdx parses the JSX, and the handlers below turn each site component
// into plain HTML. Interactive parts (Toc, demos) become links or are left out. Every
// link, image and anchor gets an absolute https://nilmamano.com URL.
import fs from "fs";
import path from "path";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkMdx from "remark-mdx";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import { toHtml } from "hast-util-to-html";
import sharp from "sharp";
import { headingId } from "./heading-id";
import { SITE_URL } from "./site-url";

type Hast = any;
type State = { all: (node: any) => Hast[] };

const el = (tagName: string, properties: Record<string, unknown> = {}, children: Hast[] = []): Hast => ({
  type: "element",
  tagName,
  properties,
  children,
});
const text = (value: string): Hast => ({ type: "text", value });

// Evaluates a JSX attribute expression when it is a literal (true, 2, "x", [{...}]).
// Returns undefined for anything else, such as style objects with variables.
function literal(node: any): unknown {
  switch (node?.type) {
    case "Program":
      return node.body.length === 1 ? literal(node.body[0]) : undefined;
    case "ExpressionStatement":
      return literal(node.expression);
    case "Literal":
      return node.value;
    case "TemplateLiteral":
      return node.expressions.length ? undefined : node.quasis.map((q: any) => q.value.cooked).join("");
    case "UnaryExpression":
      return node.operator === "-" && typeof literal(node.argument) === "number" ? -(literal(node.argument) as number) : undefined;
    case "ArrayExpression":
      return node.elements.map(literal);
    case "ObjectExpression": {
      const out: Record<string, unknown> = {};
      for (const p of node.properties) {
        if (p.type !== "Property") return undefined;
        const key = p.key.type === "Identifier" ? p.key.name : p.key.value;
        out[key] = literal(p.value);
      }
      return out;
    }
    default:
      return undefined;
  }
}

function attributes(node: any): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const a of node.attributes ?? []) {
    if (a.type !== "mdxJsxAttribute") continue;
    if (a.value === null || a.value === undefined) out[a.name] = true;
    else if (typeof a.value === "string") out[a.name] = a.value;
    else out[a.name] = literal(a.value.data?.estree);
  }
  return out;
}

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

// The caption markdown subset of components/parse-caption.tsx: **bold**, [links](href), `code`.
function caption(value: string): Hast[] {
  const parts: Hast[] = [];
  const pattern = /\*\*(.*?)\*\*|\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`/g;
  let last = 0;
  for (const m of value.matchAll(pattern)) {
    if (m.index! > last) parts.push(text(value.slice(last, m.index)));
    if (m[1] !== undefined) parts.push(el("strong", {}, [text(m[1])]));
    else if (m[4] !== undefined) parts.push(el("code", {}, [text(m[4])]));
    else parts.push(el("a", { href: m[3] }, [text(m[2])]));
    last = m.index! + m[0].length;
  }
  if (last < value.length) parts.push(text(value.slice(last)));
  return parts;
}

const figure = (media: Hast, cap: unknown) =>
  el("figure", {}, str(cap) ? [media, el("figcaption", {}, caption(str(cap)))] : [media]);

const image = (src: unknown, alt: unknown) => el("img", { src: str(src), alt: str(alt) });

// The site components (components/MdxComponents.tsx), as plain HTML.
const COMPONENTS: Record<string, (props: Record<string, unknown>, children: Hast[]) => Hast | Hast[] | null> = {
  BlogImage: (p) => figure(image(p.src, p.alt), p.caption),
  // Substack drops videos, so the feed shows <name>.gif when it sits next to <name>.mp4 in public/.
  BlogVideo: (p) => {
    const gif = str(p.src).replace(/\.mp4$/, ".gif");
    return gif !== str(p.src) && fs.existsSync(path.join(process.cwd(), "public", gif))
      ? figure(image(gif, p.caption || "Screen recording"), p.caption)
      : figure(el("p", {}, [el("a", { href: str(p.src) }, [text("Watch the video")])]), p.caption);
  },
  BlogCarousel: (p) =>
    (Array.isArray(p.images) ? p.images : []).map((img: any) => figure(image(img?.src, img?.alt), img?.caption)),
  DemoEmbed: (p) => el("p", {}, [el("a", { href: str(p.href) }, [text(`Try the demo: ${str(p.title)}`)])]),
  BlogTable: (p, children) => [...children, ...(str(p.caption) ? [el("p", {}, [el("em", {}, caption(str(p.caption)))])] : [])],
  Callout: (p, children) =>
    el("blockquote", {}, [...(str(p.title) ? [el("p", {}, [el("strong", {}, [text(str(p.title))])])] : []), ...children]),
  Problem: (p) => [
    el("h4", {}, [text(`Problem ${str(p.number)}: ${str(p.title)}`)]),
    el("p", {}, [el("a", { href: str(p.link) }, [text("Try it yourself →")])]),
  ],
  Solution: (p) => [
    el("h4", {}, [text(`Solution ${str(p.number)}: ${str(p.title)}`)]),
    el("p", {}, [el("a", { href: str(p.link) }, [text("Full code & other languages →")])]),
  ],
  Collapsible: (p, children) => [el("p", str(p.id) ? { id: str(p.id) } : {}, [el("strong", {}, [text(str(p.title))])]), ...children],
  Toc: () => null,
  Table: (_p, c) => el("table", {}, c),
  TableHeader: (_p, c) => el("thead", {}, c),
  TableBody: (_p, c) => el("tbody", {}, c),
  TableRow: (_p, c) => el("tr", {}, c),
  TableHead: (_p, c) => el("th", {}, c),
  TableCell: (_p, c) => el("td", {}, c),
  TableCaption: (_p, c) => el("caption", {}, c),
};

// HTML attributes that survive on plain tags (<div>, <a>, <img>...). Styles and
// classes are site-specific and dropped.
const KEEP = new Set(["href", "src", "alt", "title", "width", "height", "colSpan", "rowSpan"]);

function jsx(state: State, node: any): Hast | Hast[] | undefined {
  const children = state.all(node);
  const name: string | null = node.name;
  if (!name) return children; // a fragment
  const props = attributes(node);
  const component = COMPONENTS[name];
  if (component) return component(props, children) ?? undefined;
  // Another component: keep its content only.
  if (/^[A-Z]/.test(name)) return children;
  const kept: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) if (KEEP.has(k) && (typeof v === "string" || typeof v === "number")) kept[k] = v;
  return el(name, kept, children);
}

// A text expression is kept only when it is a string literal, such as {" "}.
function expression(_state: State, node: any): Hast | undefined {
  const value = literal(node.data?.estree);
  return typeof value === "string" ? text(value) : undefined;
}

const URL_PROPS = ["href", "src"];

// Makes site paths and in-page anchors absolute, so they work in a feed reader or importer.
function absolutize(node: Hast, postUrl: string) {
  if (node.type === "element") {
    for (const prop of URL_PROPS) {
      const v = node.properties?.[prop];
      if (typeof v !== "string") continue;
      // Resolve as a browser does on the post page: "#fn-1", "/blog/x", "./x".
      if (v && !/^[a-z][a-z0-9+.-]*:/i.test(v)) node.properties[prop] = new URL(v, postUrl).href;
    }
  }
  for (const child of node.children ?? []) absolutize(child, postUrl);
}

const hastText = (node: Hast): string =>
  node.type === "text" ? node.value : (node.children ?? []).map(hastText).join("");

// Gives markdown headings the ids they have on the post page. The headings of Problem
// and Solution have no id on the page, so they get none here.
function heading(state: any, node: any): Hast {
  const h = el(`h${node.depth}`, {}, state.all(node));
  h.properties.id = headingId(hastText(h));
  return h;
}

// Pixel size of an image in public/, or null (another site, a missing file).
async function imageSize(url: string) {
  if (!url.startsWith(`${SITE_URL}/`)) return null;
  const file = path.join(process.cwd(), "public", decodeURIComponent(new URL(url).pathname));
  if (!fs.existsSync(file)) return null;
  const { autoOrient } = await sharp(file).metadata();
  return autoOrient;
}

const images = (node: Hast): Hast[] =>
  node.type === "element" && node.tagName === "img" ? [node] : (node.children ?? []).flatMap(images);

// Substack skips an image with a stated height below about 300 px when it picks the post's
// thumbnail (measured on 60 posts, 2026-12-25; the smallest it took was 303 px, the largest it skipped 252).
const MIN_THUMBNAIL_HEIGHT = 300;

// Puts width and height on each image, so a page that shows the feed does not jump while they load.
// A post with only small images gets none, or it would have no thumbnail on Substack.
async function addImageSizes(tree: Hast): Promise<void> {
  const sized = await Promise.all(
    images(tree)
      .filter((img) => !img.properties.width && !img.properties.height)
      .map(async (img) => ({ img, size: await imageSize(str(img.properties.src)) }))
  );
  if (!sized.some(({ size }) => size && size.height >= MIN_THUMBNAIL_HEIGHT)) return;
  for (const { img, size } of sized) if (size) Object.assign(img.properties, { width: size.width, height: size.height });
}

const processor = unified()
  .use(remarkParse)
  .use(remarkMdx)
  .use(remarkGfm)
  .use(remarkRehype, {
    handlers: {
      heading,
      mdxJsxFlowElement: jsx,
      mdxJsxTextElement: jsx,
      mdxFlowExpression: expression,
      mdxTextExpression: expression,
      mdxjsEsm: () => undefined,
    } as any,
  });

export async function postHtml(slug: string, mdx: string): Promise<string> {
  const tree = processor.runSync(processor.parse(mdx)) as Hast;
  absolutize(tree, `${SITE_URL}/blog/${slug}`);
  await addImageSizes(tree);
  return toHtml(tree);
}
