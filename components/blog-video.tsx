"use client";

import { useRef, useState } from "react";

// A blog video that waits for a click: it shows its first frame with a play
// button, plays once, and stops on its last frame with a replay button.
// A click on a playing video pauses it.
type State = "idle" | "playing" | "paused" | "ended";

export function BlogVideoPlayer({
  src,
  width,
  muted,
}: {
  src: string;
  width: string;
  muted: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<State>("idle");

  const onClick = () => {
    const v = ref.current;
    if (!v) return;
    if (state === "playing") {
      v.pause();
      return;
    }
    if (state === "ended") v.currentTime = 0;
    void v.play();
  };

  const label =
    state === "playing" ? "Pause video" : state === "ended" ? "Replay video" : "Play video";

  return (
    <div
      style={{ position: "relative", width, maxWidth: "100%", cursor: "pointer" }}
      onClick={onClick}
      role="button"
      tabIndex={0}
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
    >
      <video
        ref={ref}
        // #t makes iOS Safari paint the first frame before playback.
        src={`${src}#t=0.001`}
        style={{ width: "100%", height: "auto", display: "block", margin: 0 }}
        className="rounded-md"
        muted={muted}
        playsInline
        preload="auto"
        onPlay={() => setState("playing")}
        onPause={(e) => {
          if (!e.currentTarget.ended) setState("paused");
        }}
        onEnded={() => setState("ended")}
      />
      {state !== "playing" && (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0,0,0,0.18)",
            borderRadius: "0.375rem",
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: "50%",
              background: "rgba(17,24,39,0.78)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 2px 10px rgba(0,0,0,0.35)",
            }}
          >
            {state === "ended" ? (
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 12a9 9 0 1 0 3-6.7" />
                <path d="M3 4v5h5" />
              </svg>
            ) : (
              <svg width="28" height="28" viewBox="0 0 24 24" fill="#fff">
                <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
              </svg>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
