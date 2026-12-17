/*
 * The vertical listing video. Every frame is drawn from the house's own photos on a canvas,
 * so the preview in the page and the exported file are the same picture.
 *
 * Order: an opening shot with the address, each staged room (empty, then revealed), a closing card.
 */

export const REEL = { width: 1080, height: 1920, fps: 30 };
export const MAX_REEL_ROOMS = 8;
export const MAX_REEL_TEXT = 60;

/** One picture, and the picture it was made from if there's a change worth showing. */
export type ReelShot = { id: string; label: string; detail: string | null; before: string | null; after: string };

export type ReelPace = "quick" | "relaxed";

export type ReelSpec = {
  opening: ReelShot | null;
  rooms: ReelShot[];
  title: string;
  subtitle: string;
  closing: string;
  pace: ReelPace;
  /** Show each room empty before the furniture appears. */
  reveal: boolean;
};

type Scene = {
  kind: "open" | "room" | "close";
  start: number;
  length: number;
  before: string | null;
  after: string;
  heading: string;
  line: string;
  /** Small print: a staged room is always labelled, even behind the address. */
  note?: string;
  /** Which way the camera drifts. */
  drift: 1 | -1;
};

const PACES: Record<ReelPace, { open: number; room: number; still: number; close: number }> = {
  quick: { open: 2.2, room: 3.4, still: 2.2, close: 2 },
  relaxed: { open: 3, room: 4.8, still: 3.2, close: 2.6 },
};
const FADE = 0.35;
const STAGED = "Virtually staged";

export type Reel = { scenes: Scene[]; duration: number; images: string[] };

export function buildReel(spec: ReelSpec): Reel {
  const pace = PACES[spec.pace];
  const scenes: Scene[] = [];
  let at = 0;
  const push = (s: Omit<Scene, "start" | "drift">) => {
    scenes.push({ ...s, start: at, drift: scenes.length % 2 ? -1 : 1 });
    at += s.length;
  };
  // Without an exterior, open on the first finished room: the result makes the best hook.
  const cover = spec.opening ?? spec.rooms[0];
  if (cover) {
    push({
      kind: "open",
      length: pace.open,
      before: spec.opening?.before ?? null,
      after: cover.after,
      heading: spec.title,
      line: spec.subtitle,
      note: spec.opening ? undefined : STAGED,
    });
  }
  for (const r of spec.rooms) {
    const before = spec.reveal ? r.before : null;
    push({
      kind: "room",
      length: before ? pace.room : pace.still,
      before,
      after: r.after,
      heading: r.label,
      line: STAGED,
    });
  }
  if (cover) {
    push({
      kind: "close",
      length: pace.close,
      before: null,
      after: cover.after,
      heading: spec.closing || spec.title,
      line: spec.closing ? [spec.title, spec.subtitle].filter(Boolean).join(", ") : spec.subtitle,
    });
  }
  const images = [...new Set(scenes.flatMap((s) => (s.before ? [s.before, s.after] : [s.after])))];
  return { scenes, duration: at, images };
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type ReelImage = { source: CanvasImageSource; width: number; height: number };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => {
  const x = clamp(v);
  return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
};
/** 0 until `from`, 1 after `to`, smooth between. */
const ramp = (t: number, from: number, to: number) => ease((t - from) / (to - from));

/** Fills the tall frame. `pan` runs from the photo's left edge (0) to its right (1). */
function drawCover(ctx: Ctx, img: ReelImage, pan: number, zoom: number) {
  const { width: W, height: H } = REEL;
  const scale = Math.max(W / img.width, H / img.height) * zoom;
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img.source, (W - w) * pan, (H - h) / 2, w, h);
}

function wrap(ctx: Ctx, text: string, maxWidth: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Sets the largest size, down to a floor, that fits the text in the given number of lines. */
function fitHeading(ctx: Ctx, text: string, font: string, size: number, maxWidth: number, maxLines: number) {
  for (let s = size; ; s -= 4) {
    ctx.font = `600 ${s}px ${font}`;
    const lines = wrap(ctx, text, maxWidth);
    const fits = lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxWidth);
    if (fits || s <= 44) return { lines: lines.slice(0, maxLines), size: s };
  }
}

// Instagram, TikTok and YouTube cover the bottom fifth and the right edge with their own buttons.
const LEFT = 84;
const TEXT_WIDTH = 800;
const TEXT_BOTTOM = 1480;

function drawText(ctx: Ctx, s: Scene, t: number, font: string, line: string, lineAlpha: number) {
  const { width: W, height: H } = REEL;
  const enter = ramp(t, 0.1, 0.65);
  const big = s.kind !== "room";
  const { lines, size } = fitHeading(ctx, s.heading, font, big ? 104 : 84, TEXT_WIDTH, big ? 3 : 2);
  const lead = size * 1.06;
  const gap = (line ? 74 : 0) + (s.note ? 60 : 0);
  const top = s.kind === "close" ? (H - lines.length * lead - gap) / 2 : TEXT_BOTTOM - lines.length * lead - gap;

  if (s.kind !== "close") {
    const shade = ctx.createLinearGradient(0, top - 300, 0, H);
    shade.addColorStop(0, "rgb(12 16 24 / 0)");
    shade.addColorStop(0.45, "rgb(12 16 24 / 0.5)");
    shade.addColorStop(1, "rgb(12 16 24 / 0.68)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, top - 300, W, H - top + 300);
  }

  ctx.save();
  ctx.globalAlpha = enter;
  ctx.translate(0, (1 - enter) * 28);
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.font = `600 ${size}px ${font}`;
  lines.forEach((l, i) => ctx.fillText(l, LEFT, top + i * lead));
  if (line) {
    ctx.globalAlpha = enter * lineAlpha;
    ctx.fillStyle = "#e3e8ef";
    let small = 42;
    do {
      ctx.font = `500 ${small}px ${font}`;
      small -= 2;
    } while (ctx.measureText(line).width > TEXT_WIDTH && small > 26);
    ctx.fillText(line, LEFT, top + lines.length * lead + 24);
  }
  if (s.note) {
    ctx.globalAlpha = enter;
    ctx.fillStyle = "#e3e8ef";
    ctx.font = `500 36px ${font}`;
    ctx.fillText(s.note, LEFT, top + lines.length * lead + (line ? 92 : 24));
  }
  ctx.restore();
}

function drawScene(ctx: Ctx, s: Scene, t: number, images: Map<string, ReelImage>, font: string) {
  const { width: W, height: H } = REEL;
  const after = images.get(s.after);
  const before = s.before ? images.get(s.before) : undefined;
  const p = clamp(t / s.length);
  // A steady drift across the room, so a wide photo still shows most of itself in a tall frame.
  // Rooms without a reveal are on screen for less time, so they travel less to keep the same calm speed.
  const travel = s.kind === "room" ? (s.before ? 0.25 : 0.16) : 0.09;
  const pan = 0.5 + s.drift * travel * (p - 0.5) * 2;
  const zoom = s.kind === "room" ? 1.02 : 1.04 + 0.05 * p;

  ctx.fillStyle = "#111722";
  ctx.fillRect(0, 0, W, H);

  if (before && after && s.kind === "room") {
    // The reveal: the same sliding handle agents use in Stagely to compare before and after.
    const k = ramp(t, s.length * 0.27, s.length * 0.27 + 0.95);
    const x = Math.round(W * k);
    drawCover(ctx, before, pan, zoom);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, x, H);
    ctx.clip();
    drawCover(ctx, after, pan, zoom);
    ctx.restore();
    // Empty, then Virtually staged: the label changes as the line passes.
    drawText(ctx, s, t, font, k > 0.5 ? s.line : "Before", Math.abs(k - 0.5) * 2);
    if (k > 0 && k < 1) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(x - 3, 0, 6, H);
      ctx.beginPath();
      ctx.arc(x, H * 0.46, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1a1e23";
      for (const d of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + d * 22, H * 0.46);
        ctx.lineTo(x + d * 8, H * 0.46 - 12);
        ctx.lineTo(x + d * 8, H * 0.46 + 12);
        ctx.fill();
      }
    }
    return;
  }

  if (before) drawCover(ctx, before, pan, zoom);
  if (after) {
    ctx.save();
    // Opening on a dusk photo: let the daylight fade.
    if (before) ctx.globalAlpha = ctx.globalAlpha * ramp(t, s.length * 0.2, s.length * 0.7);
    drawCover(ctx, after, pan, zoom);
    ctx.restore();
  }
  if (s.kind === "close") {
    ctx.fillStyle = "rgb(14 22 38 / 0.74)";
    ctx.fillRect(0, 0, W, H);
  }
  drawText(ctx, s, t, font, s.line, 1);
}

/**
 * Draws the video at `time` seconds. The canvas can be any 9:16 size. `layer` is a spare canvas
 * of the same size, used to fade one scene into the next.
 */
export function drawReel(
  canvas: HTMLCanvasElement,
  layer: HTMLCanvasElement,
  reel: Reel,
  time: number,
  images: Map<string, ReelImage>,
  font: string,
) {
  const ctx = canvas.getContext("2d")!;
  const k = canvas.width / REEL.width;
  const t = Math.min(Math.max(0, time), reel.duration - 0.001);
  const index = Math.max(0, reel.scenes.findIndex((s) => t < s.start + s.length));
  const scene = reel.scenes[index];
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.globalAlpha = 1;
  if (!scene) {
    ctx.fillStyle = "#111722";
    ctx.fillRect(0, 0, REEL.width, REEL.height);
    return;
  }
  const into = t - scene.start;
  const prev = reel.scenes[index - 1];
  if (!prev || into >= FADE) {
    drawScene(ctx, scene, into, images, font);
    return;
  }
  drawScene(ctx, prev, prev.length + into, images, font);
  const top = layer.getContext("2d")!;
  top.setTransform(k, 0, 0, k, 0, 0);
  top.globalAlpha = 1;
  drawScene(top, scene, into, images, font);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = into / FADE;
  ctx.drawImage(layer, 0, 0);
  ctx.globalAlpha = 1;
}
