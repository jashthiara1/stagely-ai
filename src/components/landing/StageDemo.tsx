"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { STYLES } from "@/lib/staging";

/** The staging screen with one sample room. The button works; the sample was staged beforehand. */
export default function StageDemo({ empty, staged }: { empty: string; staged: string }) {
  const [step, setStep] = useState<"empty" | "working" | "staged">("empty");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const run = () => {
    if (step === "working") return;
    if (step === "staged") return setStep("empty");
    setStep("working");
    timer.current = setTimeout(() => setStep("staged"), 1700);
  };

  const size = { width: 2400, height: 1800, quality: 90, sizes: "(min-width: 1024px) 60vw, 100vw" };
  return (
    <div className="ui lp-app" data-step={step}>
      <div className="lp-app__bar">
        <span>Cedar Point</span>
        <span>Entry</span>
      </div>
      <div className="lp-app__body">
        <div className="lp-app__photo">
          <div className="lp-app__frame">
            <Image src={empty} alt="An empty entry hall with a floating staircase and a cedar ceiling" {...size} />
            <Image
              src={staged}
              alt={
                step === "staged" ? "The same entry hall with a round table, a wool rug, a bench and a chandelier" : ""
              }
              className="lp-app__after"
              {...size}
            />
            <span className="lp-app__scan" aria-hidden="true" />
            <span className="lp-tag lp-tag--left lp-app__tag">Virtually staged</span>
          </div>
          <div className="lp-app__versions" aria-hidden="true">
            <div className={step === "staged" ? undefined : "is-on"}>
              <Image src={empty} alt="" width={48} height={48} />
              <span>
                <b>Original</b>As uploaded
              </span>
            </div>
            <div className={`lp-app__new ${step === "staged" ? "is-on" : ""}`}>
              <Image src={staged} alt="" width={48} height={48} />
              <span>
                <b>Staged 1</b>Luxury
              </span>
            </div>
          </div>
        </div>

        <div className="lp-app__panel">
          <div className="lp-app__field" aria-hidden="true">
            <b>Room</b>
            <span className="lp-app__select">
              Entry
              <svg viewBox="0 0 12 12" width="12" height="12">
                <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </span>
          </div>
          <div className="lp-app__field lp-app__styles" aria-hidden="true">
            <b>Style</b>
            <div>
              {STYLES.map((s) => (
                <span key={s.id} className={s.id === "luxury" ? "is-on" : undefined}>
                  <i>
                    {s.swatch.map((c) => (
                      <i key={c} style={{ background: c }} />
                    ))}
                  </i>
                  {s.name}
                </span>
              ))}
            </div>
          </div>
          <div className="lp-app__field lp-app__note" aria-hidden="true">
            <b>Anything specific?</b>
            <span>Leave the stairs clear</span>
          </div>
          <button
            type="button"
            className="btn btn--primary lp-app__run"
            onClick={run}
            aria-disabled={step === "working"}
          >
            {step === "empty" ? "Stage room" : step === "working" ? "Staging…" : "Show the empty room"}
          </button>
          <span className="lp-sr" role="status">
            {step === "staged" ? "The room is staged." : ""}
          </span>
        </div>
      </div>
    </div>
  );
}
