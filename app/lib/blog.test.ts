// Run: bun test app/lib
import { expect, test } from "bun:test";
import { canonicalUrl, type BlogPost } from "./blog";

test("isomux.com is the canonical site of published Isomux posts only", () => {
  const url = (categories?: string[]) => canonicalUrl({ slug: "x", categories } as BlogPost);
  expect(url(["Isomux", "ai"])).toBe("https://isomux.com/blog/x");
  expect(url(["isomux", "wip"])).toBe("https://nilmamano.com/blog/x");
  expect(url(["ai"])).toBe("https://nilmamano.com/blog/x");
  expect(url()).toBe("https://nilmamano.com/blog/x");
});
