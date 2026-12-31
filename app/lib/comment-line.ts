// The posts end with a line that sends comments to LinkedIn and X. The site also has
// its own comment box, so the post page adds a link to it. The RSS feed (isomux.com,
// Substack) has no comment box and keeps the line as written in the post.
export function linkCommentBox(content: string): string {
  return content.replace(
    "_Want to leave a comment? You can post under the [",
    "_Want to leave a comment? You can post it [below](#comments), or under the ["
  );
}
