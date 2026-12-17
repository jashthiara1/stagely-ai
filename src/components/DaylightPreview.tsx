"use client";

import { useEffect, useRef, useState } from "react";
import { prepare, relight, type Prepared, type Scene } from "@/lib/daylight";

function load(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    // Cloudinary allows this, and the canvas can't read the pixels without it.
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("load"));
    img.src = src;
  });
}

function pixels(img: HTMLImageElement, w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

/** The photo, relit live as the sliders move. */
export default function DaylightPreview({
  image,
  sky,
  scene,
  time,
  lights,
  label,
  className,
  onError,
}: {
  image: string;
  sky: string | null;
  scene: Scene;
  time: number;
  lights: number;
  label: string;
  className?: string;
  onError: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState<Prepared | null>(null);

  useEffect(() => {
    let stale = false;
    (async () => {
      try {
        const [photo, mask] = await Promise.all([load(image), sky ? load(sky) : null]);
        if (stale) return;
        const w = photo.naturalWidth;
        const h = photo.naturalHeight;
        let outline: Uint8ClampedArray | null = null;
        if (mask) {
          const m = pixels(mask, w, h);
          outline = new Uint8ClampedArray(w * h);
          for (let i = 0; i < outline.length; i++) outline[i] = m[i * 4];
        }
        setReady(prepare(pixels(photo, w, h), w, h, outline, scene));
      } catch {
        if (!stale) onError();
      }
    })();
    return () => {
      stale = true;
    };
    // onError is only a message; a new one shouldn't reload the photo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, sky, scene]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!ready || !canvas) return;
    const frame = requestAnimationFrame(() => {
      if (canvas.width !== ready.w || canvas.height !== ready.h) {
        canvas.width = ready.w;
        canvas.height = ready.h;
      }
      const ctx = canvas.getContext("2d")!;
      const out = ctx.createImageData(ready.w, ready.h);
      relight(ready, time, lights, out.data);
      ctx.putImageData(out, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, time, lights]);

  return <canvas ref={canvasRef} role="img" aria-label={label} className={className} />;
}
