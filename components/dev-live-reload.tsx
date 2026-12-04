"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Dev only: refreshes the page when a post, feed post or review note changes
// on disk. Polling works through any proxy, where the dev websocket may not.
export default function DevLiveReload() {
  const router = useRouter();
  useEffect(() => {
    let last: number | null = null;
    let busy = false;
    const tick = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch("/api/dev/content-version", { cache: "no-store" });
        const { v } = await res.json();
        if (last !== null && v !== last) router.refresh();
        last = v;
      } catch {
      } finally {
        busy = false;
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [router]);
  return null;
}
