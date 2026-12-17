"use client";

import { useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import Image from "next/image";

/** Two lined-up photos with a line to drag between them. */
export default function RoomReveal({
  empty,
  staged,
  alt,
  tags,
  width,
  height,
  sizes,
  start,
  intro = false,
}: {
  empty: string;
  staged: string;
  alt: string;
  /** What the left (before) and right (after) sides show. The right one also names the slider. */
  tags: [string, string];
  width: number;
  height: number;
  sizes: string;
  /** Where the line rests, as a percentage from the left. */
  start: number;
  /** Sweep the line across once as the page opens. */
  intro?: boolean;
}) {
  const id = useId();
  const [at, setAt] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const drag = (e: PointerEvent) => {
    const box = boxRef.current!.getBoundingClientRect();
    setAt(Math.round(Math.min(100, Math.max(0, ((e.clientX - box.left) / box.width) * 100)) * 10) / 10);
  };

  const shown = at ?? start;
  return (
    <div
      ref={boxRef}
      className={`lp-reveal ${intro && at === null ? "lp-reveal--intro" : ""}`}
      style={{ "--start": `${start}%`, "--x": `${shown}%` } as CSSProperties}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e);
      }}
    >
      <Image
        src={empty}
        alt={alt}
        width={width}
        height={height}
        sizes={sizes}
        quality={90}
        preload={intro}
        draggable={false}
      />
      <Image
        src={staged}
        alt=""
        width={width}
        height={height}
        sizes={sizes}
        quality={90}
        preload={intro}
        draggable={false}
        className="lp-reveal__top"
      />
      <span className={`lp-tag lp-tag--left ${shown < 22 ? "is-off" : ""}`}>{tags[0]}</span>
      <label htmlFor={id} className={`lp-tag lp-tag--right ${shown > 66 ? "is-off" : ""}`}>
        {tags[1]}
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        value={Math.round(shown)}
        onChange={(e) => setAt(Number(e.target.value))}
        aria-valuetext={`${100 - Math.round(shown)}% of the photo`}
      />
      <span className="lp-reveal__line" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M9 6l-6 6 6 6zM15 6l6 6-6 6z" fill="currentColor" />
        </svg>
      </span>
    </div>
  );
}
