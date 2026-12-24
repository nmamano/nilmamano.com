import { getAllPosts } from "../lib/blog";
import { NextResponse } from "next/server";
import { postHtml } from "../lib/feed-html";

export const dynamic = "force-static";
const siteUrl = "https://nilmamano.com";

function formatRssDate(date: string | Date): string {
  return new Date(date).toUTCString();
}

function escapeCdata(text: string): string {
  return text.replaceAll("]]>", "]]]]><![CDATA[>");
}

function escapeXml(text: string): string {
  return text.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case "'":
        return "&apos;";
      case '"':
        return "&quot;";
      default:
        return c;
    }
  });
}

export async function GET() {
  const posts = getAllPosts().sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  const rendered = await Promise.all(
    posts.map(async (post) => {
      const postUrl = `${siteUrl}/blog/${post.slug}`;
      const categories = (post.categories ?? [])
        .map((c) => `\n      <category>${escapeXml(c.toLowerCase())}</category>`)
        .join("");
      // The post's og:image.
      const cover = post.coverImage
        ? `\n      <media:content url="${escapeXml(new URL(post.coverImage, siteUrl).href)}" medium="image"/>`
        : "";
      const html = await postHtml(post.slug, post.content);
      const description = post.excerpt ? escapeCdata(post.excerpt) : "";

      return `
    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${postUrl}</link>
      <guid>${postUrl}</guid>
      <pubDate>${formatRssDate(post.date)}</pubDate>${categories}${cover}
      <description><![CDATA[${description}]]></description>
      <content:encoded><![CDATA[${escapeCdata(html)}]]></content:encoded>
    </item>`;
    })
  );
  const items = rendered.join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Nil Pointers</title>
    <link>${siteUrl}</link>
    <atom:link href="${siteUrl}/rss.xml" rel="self" type="application/rss+xml" />
    <description>Computer scientist, software engineer, author.</description>
    <language>en</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>`;

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
    },
  });
}
