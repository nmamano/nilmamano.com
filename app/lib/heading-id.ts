// The id of a post heading, from its plain text. The post pages (components/MdxComponents.tsx)
// and the RSS feed (feed-html.ts) both use it, so a #fragment link works on either copy.
export const headingId = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
