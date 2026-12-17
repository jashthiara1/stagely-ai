/*
 * Day to night for exterior photos.
 *
 * This relights the agent's own photo: it swaps the sky's colour, dims and tints the daylight,
 * and turns on the windows and outdoor lamps. Nothing is redrawn, so the house can't change.
 *
 * Plain maths on pixels with no browser or server APIs, so the live preview (canvas) and the
 * saved full-size image (sharp) come from exactly the same code.
 */

/** Corners in fractions of the photo (0 to 1): top left, top right, bottom right, bottom left. */
export type Pane = [number, number][];
/** What Claude found in the photo. Positions are fractions, so they fit any size of it. */
export type Scene = { panes: Pane[]; lamps: [number, number][] };

export type TimeId = "golden" | "dusk" | "night";

export const TIMES: { id: TimeId; name: string; value: number }[] = [
  { id: "golden", name: "Golden hour", value: 33 },
  { id: "dusk", name: "Dusk", value: 67 },
  { id: "night", name: "Night", value: 100 },
];

/** The named time nearest to a slider value. */
export function timeNear(value: number) {
  return TIMES.reduce((best, t) => (Math.abs(t.value - value) < Math.abs(best.value - value) ? t : best));
}

export const timeById = (id: string | null) => TIMES.find((t) => t.id === id) ?? null;

type RGB = [number, number, number];

type Look = {
  at: number;
  /** Daylight that's left, per channel, in linear light. */
  ambient: RGB;
  /** How much direct sun and harsh highlights are flattened. */
  soften: number;
  saturation: number;
  skyTop: RGB;
  skyLow: RGB;
  cloud: RGB;
  /** How much of the real sky is replaced. */
  skyMix: number;
  lights: number;
};

// Colours here are ordinary 0-255 screen colours; ambient is a linear multiplier.
const LOOKS: Look[] = [
  { at: 0, ambient: [1, 1, 1], soften: 0, saturation: 1, skyTop: [92, 142, 200], skyLow: [190, 212, 232], cloud: [255, 255, 255], skyMix: 0, lights: 0 },
  { at: 0.33, ambient: [0.86, 0.62, 0.44], soften: 0.35, saturation: 1, skyTop: [98, 124, 168], skyLow: [250, 186, 122], cloud: [255, 206, 160], skyMix: 0.94, lights: 0.4 },
  { at: 0.67, ambient: [0.4, 0.42, 0.58], soften: 1.1, saturation: 0.82, skyTop: [32, 48, 98], skyLow: [222, 138, 120], cloud: [214, 140, 150], skyMix: 1, lights: 0.9 },
  { at: 1, ambient: [0.12, 0.145, 0.26], soften: 1.6, saturation: 0.6, skyTop: [9, 14, 34], skyLow: [34, 46, 82], cloud: [52, 62, 92], skyMix: 1, lights: 1 },
];

const WARM: RGB = [1, 0.56, 0.2];

const TO_LINEAR = new Float32Array(256).map((_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const STEPS = 4095;
const TO_SCREEN = new Uint8ClampedArray(STEPS + 1).map((_, i) => {
  const c = i / STEPS;
  return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
});
const screen = (v: number) => TO_SCREEN[v <= 0 ? 0 : v >= 1 ? STEPS : (v * STEPS) | 0];

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mix3 = (a: RGB, b: RGB, k: number): RGB => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const linear3 = (c: RGB): RGB => [TO_LINEAR[c[0] | 0], TO_LINEAR[c[1] | 0], TO_LINEAR[c[2] | 0]];

function lookAt(t: number): Look {
  const i = Math.max(1, LOOKS.findIndex((l) => l.at >= t));
  const a = LOOKS[i - 1];
  const b = LOOKS[i];
  const k = (t - a.at) / (b.at - a.at);
  return {
    at: t,
    ambient: mix3(a.ambient, b.ambient, k),
    soften: mix(a.soften, b.soften, k),
    saturation: mix(a.saturation, b.saturation, k),
    skyTop: mix3(a.skyTop, b.skyTop, k),
    skyLow: mix3(a.skyLow, b.skyLow, k),
    cloud: mix3(a.cloud, b.cloud, k),
    skyMix: mix(a.skyMix, b.skyMix, k),
    lights: mix(a.lights, b.lights, k),
  };
}

/** Three box blurs, which is close to a soft round blur. */
function blur(src: Float32Array, w: number, h: number, radius: number) {
  const r = Math.max(1, Math.round(radius));
  const span = r * 2 + 1;
  const a = new Float32Array(src);
  const b = new Float32Array(src.length);
  const pass = (from: Float32Array, to: Float32Array, lines: number, length: number, line: number, step: number) => {
    for (let l = 0; l < lines; l++) {
      const start = l * line;
      let sum = 0;
      for (let i = -r; i <= r; i++) if (i >= 0 && i < length) sum += from[start + i * step];
      for (let i = 0; i < length; i++) {
        to[start + i * step] = sum / span;
        const next = i + r + 1;
        const last = i - r;
        if (next < length) sum += from[start + next * step];
        if (last >= 0) sum -= from[start + last * step];
      }
    }
  };
  for (let n = 0; n < 3; n++) {
    pass(a, b, h, w, w, 1);
    pass(b, a, w, h, 1, w);
  }
  return a;
}

/** Fills a four-cornered shape. */
function fillPane(out: Float32Array, w: number, h: number, pane: Pane) {
  const p = pane.map(([x, y]) => [x * w, y * h]);
  const top = Math.max(0, Math.floor(Math.min(...p.map((c) => c[1]))));
  const bottom = Math.min(h - 1, Math.ceil(Math.max(...p.map((c) => c[1]))));
  for (let y = top; y <= bottom; y++) {
    const cy = y + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < p.length; i++) {
      const [x1, y1] = p[i];
      const [x2, y2] = p[(i + 1) % p.length];
      if (y1 <= cy !== y2 <= cy) xs.push(x1 + ((cy - y1) / (y2 - y1)) * (x2 - x1));
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = Math.max(0, Math.round(xs[i]));
      const to = Math.min(w, Math.round(xs[i + 1]));
      for (let x = from; x < to; x++) out[y * w + x] = 1;
    }
  }
}

export type Prepared = {
  w: number;
  h: number;
  rgba: Uint8ClampedArray | Uint8Array;
  sky: Uint8ClampedArray | Uint8Array | null;
  glass: Float32Array;
  /** Light that spills from the windows and lamps onto what's around them. */
  spill: Float32Array;
  lamps: Float32Array;
  skyBottom: number;
  skyMean: number;
};

/**
 * The outline stops at the edge of a tree, but daytime sky still shows between its leaves.
 * Adds pixels close to the sky that are clearly sky blue.
 */
function fillGaps(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, sky: Uint8ClampedArray | Uint8Array) {
  const out = new Uint8ClampedArray(sky);
  const base = new Float32Array(w * h);
  for (let i = 0; i < base.length; i++) base[i] = sky[i] / 255;
  const near = blur(base, w, h, Math.max(w, h) * 0.022);
  for (let i = 0; i < out.length; i++) {
    if (out[i] > 250 || near[i] < 0.004) continue;
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    const blue = Math.min(1, Math.max(0, (b - r - 14) / 40)) * Math.min(1, Math.max(0, (b - g + 4) / 16));
    const bright = Math.min(1, Math.max(0, (b - 85) / 45));
    out[i] = Math.max(out[i], 255 * blue * bright * Math.min(1, near[i] / 0.03));
  }
  return out;
}

/** The slow part, done once per photo. `outline` is one byte per pixel: 255 is sky. */
export function prepare(
  rgba: Uint8ClampedArray | Uint8Array,
  w: number,
  h: number,
  outline: Uint8ClampedArray | Uint8Array | null,
  scene: Scene,
): Prepared {
  const sky = outline && fillGaps(rgba, w, h, outline);
  const size = Math.max(w, h);
  const hard = new Float32Array(w * h);
  for (const p of scene.panes) fillPane(hard, w, h, p);

  const points = new Float32Array(w * h);
  for (const [lx, ly] of scene.lamps) {
    const cx = lx * w;
    const cy = ly * h;
    const r = size * 0.006;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, cy + r); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, cx + r); x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) points[y * w + x] = 1;
  }

  const near = blur(hard, w, h, size * 0.012);
  const far = blur(hard, w, h, size * 0.04);
  const lampNear = blur(points, w, h, size * 0.008);
  const lampFar = blur(points, w, h, size * 0.035);
  const spill = new Float32Array(w * h);
  for (let i = 0; i < spill.length; i++) {
    spill[i] = near[i] * 0.7 + far[i] * 2.2 + lampNear[i] * 1.2 + lampFar[i] * 14;
  }

  let skyBottom = 0;
  let sum = 0;
  let count = 0;
  if (sky) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (sky[i] < 128) continue;
        skyBottom = y;
        const o = i * 4;
        sum += 0.2126 * TO_LINEAR[rgba[o]] + 0.7152 * TO_LINEAR[rgba[o + 1]] + 0.0722 * TO_LINEAR[rgba[o + 2]];
        count++;
      }
    }
  }
  return {
    w,
    h,
    rgba,
    sky,
    glass: blur(hard, w, h, Math.max(1, size * 0.0006)),
    spill,
    lamps: blur(points, w, h, Math.max(1, size * 0.0015)),
    skyBottom: Math.max(1, skyBottom),
    skyMean: count ? sum / count : 0.5,
  };
}

/** 0 at a pane's edge to about 1 in its middle. */
const near = (p: Prepared, i: number) => Math.min(1, p.spill[i] / 1.6);

/**
 * Paints the photo at a time of day into `out` (RGBA).
 * time: 0 is the photo as taken, 100 is night. lights: 0 is off, 100 is full.
 */
export function relight(p: Prepared, time: number, lights: number, out: Uint8ClampedArray | Uint8Array) {
  const { w, h, rgba, sky, glass, spill, lamps } = p;
  if (time <= 0) {
    out.set(rgba);
    return;
  }
  const look = lookAt(Math.min(1, time / 100));
  const on = look.lights * (lights / 100);
  const top = linear3(look.skyTop);
  const low = linear3(look.skyLow);
  const cloud = linear3(look.cloud);
  const [ar, ag, ab] = look.ambient;

  for (let y = 0; y < h; y++) {
    const g = Math.min(1, y / p.skyBottom) ** 1.4;
    const sr = mix(top[0], low[0], g);
    const sg = mix(top[1], low[1], g);
    const sb = mix(top[2], low[2], g);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const o = i * 4;
      const r0 = TO_LINEAR[rgba[o]];
      const g0 = TO_LINEAR[rgba[o + 1]];
      const b0 = TO_LINEAR[rgba[o + 2]];
      const lum = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;

      // Daylight fades, highlights flatten, colours quieten.
      const k = 1 / (1 + look.soften * lum);
      const s = look.saturation;
      let r = mix(lum, r0, s) * k * ar;
      let gr = mix(lum, g0, s) * k * ag;
      let b = mix(lum, b0, s) * k * ab;

      const m = sky ? (sky[i] / 255) * look.skyMix : 0;
      if (m > 0) {
        // Keep the real clouds: where the sky was brighter than average, tint toward cloud colour.
        const c = Math.max(0, Math.min(1, (lum - p.skyMean * 0.8) / 0.7)) * 0.55;
        r = mix(r, mix(sr, cloud[0], c), m);
        gr = mix(gr, mix(sg, cloud[1], c), m);
        b = mix(b, mix(sb, cloud[2], c), m);
      }

      if (on > 0) {
        const ground = 1 - (sky ? sky[i] / 255 : 0);
        // Light landing on nearby surfaces takes on their colour.
        const l = spill[i] * on * ground;
        r += (r0 * 0.85 + 0.02) * WARM[0] * l;
        gr += (g0 * 0.85 + 0.02) * WARM[1] * l;
        b += (b0 * 0.85 + 0.02) * WARM[2] * l;
        // Glass glows; pale glazing bars in front of it stay visible.
        const inside = glass[i] * on;
        if (inside > 0.003) {
          // What's faintly visible in the glass by day shapes the light, so it isn't a flat panel.
          const detail = 0.3 + 0.75 * Math.min(1, Math.sqrt(lum) * 2.1);
          const v = detail * (0.8 + 0.45 * near(p, i));
          r = mix(r, WARM[0] * v, inside * 0.92);
          gr = mix(gr, WARM[1] * v * (0.85 + 0.3 * detail), inside * 0.92);
          b = mix(b, WARM[2] * v * (0.7 + 0.6 * detail), inside * 0.92);
        }
        const bulb = lamps[i] * on;
        r += bulb * 1.2;
        gr += bulb * 0.9;
        b += bulb * 0.55;
      }

      out[o] = screen(r);
      out[o + 1] = screen(gr);
      out[o + 2] = screen(b);
      out[o + 3] = 255;
    }
  }
}
