import { readdirSync, statSync } from "fs";
import path from "path";

// Dev only: the newest edit time of the files that pages read at run time.
// DevLiveReload polls it, because Next's live updates do not watch these
// files (posts are read from disk, not imported).
const DIRS = ["blog", "posts", "ops-private/review-notes"];

export const dynamic = "force-dynamic";

function newest(dir: string): number {
  let max = 0;
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return 0;
  }
  for (const name of names) {
    try {
      const m = statSync(path.join(dir, name)).mtimeMs;
      if (m > max) max = m;
    } catch {}
  }
  return max;
}

export function GET() {
  if (process.env.NODE_ENV === "production") {
    return new Response("Not found", { status: 404 });
  }
  const root = process.cwd();
  const v = Math.max(...DIRS.map((d) => newest(path.join(root, d))));
  return Response.json({ v }, { headers: { "Cache-Control": "no-store" } });
}
