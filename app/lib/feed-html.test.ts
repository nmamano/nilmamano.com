// Run: bun test app/lib
import { describe, expect, test } from "bun:test";
import { postHtml } from "./feed-html";
import { getAllPosts } from "./blog";

describe("feed HTML", () => {
  test("a video shows its GIF when one sits next to it, else a link", async () => {
    const html = await postHtml(
      "demo",
      [
        '<BlogVideo src="/blog/decision-feed/inbox-pick.mp4" width="75%" />',
        "",
        '<BlogVideo src="/blog/demo/no-gif.mp4" caption="A clip" />',
      ].join("\n")
    );
    expect(html).toContain('<img src="https://nilmamano.com/blog/decision-feed/inbox-pick.gif" alt="Screen recording" width="');
    expect(html).toContain('<a href="https://nilmamano.com/blog/demo/no-gif.mp4">Watch the video</a>');
  });

  test("site components become plain HTML with absolute URLs", async () => {
    const html = await postHtml(
      "demo",
      [
        "<Toc />",
        "",
        "Intro with [a link](/blog/other), [a relative one](./sibling) and [an anchor](#part-2).[^1]",
        "",
        '<BlogImage src="/blog/demo/a.png" alt="A chart" caption="**Figure 1.** See [this](/papers)." />',
        "",
        '<BlogCarousel images={[{ src: "/blog/demo/b.png", alt: "B" }, { src: "/blog/demo/c.png", alt: "C", caption: "Third" }]} />',
        "",
        '<Callout title="Note">Text in a callout.</Callout>',
        "",
        '<Problem number={3} title="Two Sum" link="https://bctci.co/x" />',
        "",
        '<DemoEmbed src="https://isomux.com/demo?embed" href="https://isomux.com/demo" title="Isomux" />',
        "",
        "```python",
        "def f(x):",
        "    return x < 2 and ']]>'",
        "```",
        "",
        "{/* a comment */}",
        "",
        "[^1]: The footnote.",
      ].join("\n")
    );
    expect(html).not.toContain("Toc");
    expect(html).not.toContain("a comment");
    expect(html).toContain('<a href="https://nilmamano.com/blog/other">a link</a>');
    expect(html).toContain('href="https://nilmamano.com/blog/sibling"');
    expect(html).toContain('href="https://nilmamano.com/blog/demo#part-2"');
    expect(html).toContain('<img src="https://nilmamano.com/blog/demo/a.png" alt="A chart">');
    expect(html).toContain('<figcaption><strong>Figure 1.</strong> See <a href="https://nilmamano.com/papers">this</a>.</figcaption>');
    expect(html).toContain('<img src="https://nilmamano.com/blog/demo/c.png" alt="C"><figcaption>Third</figcaption>');
    expect(html).toContain("<blockquote><p><strong>Note</strong></p>");
    expect(html).toContain("<h4>Problem 3: Two Sum</h4>");
    expect(html).toContain('<a href="https://isomux.com/demo">Try the demo: Isomux</a>');
    expect(html).toContain('<pre><code class="language-python">def f(x):\n    return x &#x3C; 2 and \']]>\'\n</code></pre>');
    expect(html).toContain('href="https://nilmamano.com/blog/demo#user-content-fn-1"');
    expect(html).not.toMatch(/<[A-Z]/);
  });

  test("headings get the ids of the post page", async () => {
    const html = await postHtml("demo", "## What *didn't* `work`?\n\n### Part 2\n\nText.[^1]\n\n[^1]: Note.");
    expect(html).toContain('<h2 id="what-didn-t-work">');
    expect(html).toContain('<h3 id="part-2">Part 2</h3>');
    expect(html).toContain('id="footnote-label"');
  });

  test("an image in public/ gets its pixel size", async () => {
    const html = await postHtml("demo", '<BlogImage src="/og-image.jpg" alt="Card" />');
    expect(html).toMatch(/<img src="[^"]*" alt="Card" width="\d+" height="\d+">/);
  });

  test("a post with only small images states no size, so Substack still picks a thumbnail", async () => {
    const small = '<BlogImage src="/blog/the-dormant-lighthouse/map.png" alt="Small" />'; // 412x230
    expect(await postHtml("demo", small)).not.toContain(" width=");
    const mixed = await postHtml("demo", `${small}\n\n<BlogImage src="/og-image.jpg" alt="Card" />`);
    expect(mixed.match(/ width="/g)).toHaveLength(2);
  });

  test("every post renders, with no relative URL and no leftover component tag", async () => {
    const posts = getAllPosts();
    expect(posts.length).toBeGreaterThan(10);
    for (const post of posts) {
      const html = await postHtml(post.slug, post.content);
      expect(html.length).toBeGreaterThan(100);
      const relative = [...html.matchAll(/(?:href|src)="(?!https?:|mailto:)([^"]*)"/g)].map((m) => m[1]);
      expect({ slug: post.slug, relative }).toEqual({ slug: post.slug, relative: [] });
      expect({ slug: post.slug, tag: html.match(/<[A-Z][A-Za-z]*[\s/>]/)?.[0] ?? null }).toEqual({ slug: post.slug, tag: null });
    }
  }, 30_000); // renders every post: over 5 s on a busy machine
});
