export const SITE_URL = "https://nilmamano.com";

// Post images use the full https://nilmamano.com URL in production, so that
// importers that copy a page (Medium's "Import a story") can fetch them. The dev
// server keeps the site path, so a draft's new images load from the dev server.
export function publicAssetUrl(src: string): string {
  return process.env.NODE_ENV === "production" && src.startsWith("/") && !src.startsWith("//")
    ? SITE_URL + src
    : src;
}
