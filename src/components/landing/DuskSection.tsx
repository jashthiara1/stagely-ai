"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { TIMES } from "@/lib/daylight";

const STOPS = [{ name: "Day", value: 0 }, ...TIMES.map((t) => ({ name: t.name, value: t.value }))];
// One full-size photo for each stop. Dragging fades from one to the next.
const PHOTOS = ["day", "golden", "dusk", "night"];
const DUSK = 67;

export default function DuskSection() {
  const [time, setTime] = useState(DUSK);
  const frame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const goTo = (to: number) => {
    cancelAnimationFrame(frame.current);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setTime(to);
    const from = time;
    let began = 0;
    const step = (now: number) => {
      began ||= now;
      const p = Math.min(1, (now - began) / 900);
      setTime(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
      if (p < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };

  const nearest = STOPS.reduce((a, b) => (Math.abs(b.value - time) < Math.abs(a.value - time) ? b : a));
  return (
    <section
      className={`section lp-dusk ${time < 20 ? "ground-base" : "ground-inverse"}`}
      id="dusk"
      aria-labelledby="dusk-h"
    >
      <div className="wrap lp-fill">
        <div className="grid lp-head">
          <h2 className="span-5" id="dusk-h">
            Dusk photos from a daytime shot
          </h2>
          <p className="span-6 start-7">
            <label htmlFor="time-of-day">Drag the time of day.</label> Stagely changes the sky, the light and the
            windows, and the house itself stays exactly as you photographed it.
          </p>
        </div>
        <div className="lp-dusk__frame">
          {PHOTOS.map((name, i) => {
            const from = STOPS[i - 1]?.value ?? -1;
            const shown = Math.min(1, Math.max(0, (time - from) / (STOPS[i].value - from)));
            return (
              <Image
                key={name}
                src={`/landing/lake-${name}.webp`}
                alt={
                  nearest === STOPS[i] ? `A timber and stone house above the water, ${STOPS[i].name.toLowerCase()}` : ""
                }
                width={2560}
                height={1440}
                quality={90}
                sizes="(min-width: 1024px) 100vw, 180vw"
                style={{ opacity: i === 0 ? 1 : shown }}
              />
            );
          })}
        </div>
        <div className="lp-time">
          <input
            id="time-of-day"
            type="range"
            min={0}
            max={100}
            value={time}
            onChange={(e) => {
              cancelAnimationFrame(frame.current);
              setTime(Number(e.target.value));
            }}
            aria-valuetext={nearest.name}
          />
          <div className="lp-time__stops">
            {STOPS.map((s) => (
              <button key={s.name} type="button" aria-pressed={nearest === s} onClick={() => goTo(s.value)}>
                {s.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
