// Run: bun test app/lib
import { expect, test } from "bun:test";
import fs from "fs";
import path from "path";
import { linkCommentBox } from "./comment-line";

test("the comment line links to the comment box", () => {
  expect(linkCommentBox("Text.\n\n_Want to leave a comment? You can post under the [linkedin post](l) or the [X post](x)._\n")).toBe(
    "Text.\n\n_Want to leave a comment? You can post it [below](#comments), or under the [linkedin post](l) or the [X post](x)._\n"
  );
});

test("every comment line in blog/ has the wording that the page changes", () => {
  const dir = path.join(process.cwd(), "blog");
  const missed = fs.readdirSync(dir).filter((f) => {
    const text = f.endsWith(".mdx") ? fs.readFileSync(path.join(dir, f), "utf8") : "";
    return text.includes("Want to leave a comment?") && linkCommentBox(text) === text;
  });
  expect(missed).toEqual([]);
});
