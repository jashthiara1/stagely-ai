"use client";

import { useEffect, useRef, useState } from "react";
import { buildReel, drawReel, type Reel, type ReelImage } from "@/lib/reel";

const src = (name: string) => `/landing/${name}.webp`;

// The same code that makes the real videos, given three sample photos.
const FULL = buildReel({
  opening: { id: "front", label: "Front", detail: null, before: src("reel-front-day"), after: src("reel-front-dusk") },
  rooms: [
    {
      id: "dining",
      label: "Dining room",
      detail: null,
      before: src("reel-dining-empty"),
      after: src("reel-dining-staged"),
    },
    { id: "entry", label: "Entry", detail: null, before: src("reel-foyer-empty"), after: src("reel-foyer-staged") },
  ],
  title: "Cedar Point",
  subtitle: "Seattle, Washington",
  closing: "Open house Saturday, 1 to 3",
  pace: "quick",
  reveal: true,
});
// One short video per scene, so the four play one after another across the page.
const PARTS: Reel[] = FULL.scenes.map((s) => ({ scenes: [{ ...s, start: 0 }], duration: s.length, images: [] }));
const LABELS = [
  "The opening: the house at dusk with its address",
  "The dining room, empty and then furnished",
  "The entry, empty and then furnished",
  "The ending: the open house time",
];
const BLEND = 0.3;

export default function Storyboard({ heading, text }: { heading: string; text: string }) {
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const listRef = useRef<HTMLOListElement>(null);
  const clock = useRef(0);
  const [assets, setAssets] = useState<{ images: Map<string, ReelImage>; font: string } | null>(null);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    let stale = false;
    const io = new IntersectionObserver(
      async ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        const font = getComputedStyle(document.body).fontFamily;
        const [images] = await Promise.all([
          Promise.all(
            FULL.images.map(async (s) => {
              const img = new Image();
              img.src = s;
              await img.decode();
              return [s, { source: img, width: img.naturalWidth, height: img.naturalHeight }] as const;
            }),
          ),
          document.fonts.load(`600 80px ${font}`),
          document.fonts.load(`500 40px ${font}`),
        ]);
        if (stale) return;
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
        setAssets({ images: new Map(images), font });
      },
      { rootMargin: "900px" },
    );
    io.observe(listRef.current!);
    return () => {
      stale = true;
      io.disconnect();
    };
  }, []);

  // Every scene rests on its last frame.
  useEffect(() => {
    if (!assets) return;
    const spare = document.createElement("canvas");
    PARTS.forEach((part, i) => {
      const c = canvases.current[i];
      if (c) drawReel(c, spare, part, part.duration - 0.05, assets.images, assets.font);
    });
  }, [assets]);

  useEffect(() => {
    if (!assets || !playing) return;
    const spare = document.createElement("canvas");
    const still = document.createElement("canvas");
    still.width = 720;
    still.height = 1280;
    let shown = -1;
    let seen = false;
    const io = new IntersectionObserver(([e]) => (seen = e.isIntersecting));
    io.observe(listRef.current!);
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      frame = requestAnimationFrame(tick);
      const passed = Math.max(0, now - last) / 1000;
      last = now;
      if (!seen) return;
      clock.current = (clock.current + passed) % FULL.duration;
      let i = FULL.scenes.findIndex((s) => clock.current < s.start + s.length);
      // Tablets show only the first two scenes.
      if (canvases.current[i]?.offsetParent === null) {
        clock.current = 0;
        i = 0;
      }
      const part = PARTS[i];
      const c = canvases.current[i];
      if (!part || !c) return;
      const t = clock.current - FULL.scenes[i].start;
      if (i !== shown) {
        const left = canvases.current[shown];
        if (left) {
          const p = PARTS[shown];
          drawReel(left, spare, p, p.duration - 0.05, assets.images, assets.font);
          bars.current[shown]!.style.transform = "scaleX(0)";
        }
        drawReel(still, spare, part, part.duration - 0.05, assets.images, assets.font);
        shown = i;
      }
      drawReel(c, spare, part, t, assets.images, assets.font);
      if (t < BLEND) {
        // Ease out of the resting frame instead of cutting to the empty room.
        const ctx = c.getContext("2d")!;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1 - t / BLEND;
        ctx.drawImage(still, 0, 0);
        ctx.globalAlpha = 1;
      }
      bars.current[i]!.style.transform = `scaleX(${t / part.duration})`;
    });
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
    };
  }, [assets, playing]);

  return (
    <>
      <div className="grid lp-head">
        <h2 className="span-5" id="video-h">
          {heading}
        </h2>
        <p className="span-6 start-7">{text}</p>
      </div>
      <div className="lp-story-box">
        <ol className="lp-story" ref={listRef}>
          {PARTS.map((_, i) => (
            <li key={i}>
              <canvas
                ref={(el) => {
                  canvases.current[i] = el;
                }}
                width={720}
                height={1280}
                role="img"
                aria-label={LABELS[i]}
              />
              <span className="lp-story__bar" aria-hidden="true">
                <span
                  ref={(el) => {
                    bars.current[i] = el;
                  }}
                />
              </span>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="lp-story__pause"
          onClick={() => setPlaying(!playing)}
          aria-label={playing ? "Pause the video" : "Play the video"}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d={playing ? "M4.5 3h2.4v10H4.5zM9.1 3h2.4v10H9.1z" : "M5 3l8 5-8 5z"} fill="currentColor" />
          </svg>
        </button>
      </div>
    </>
  );
}
