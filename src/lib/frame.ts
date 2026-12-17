import sharp from "sharp";

/*
 * Keeps a staged photo in exactly the same frame as the photo it came from.
 *
 * Image models often zoom out, shift or stretch the room a little, which makes it look bigger
 * than it is. This finds how far the staged photo moved by matching small patches of the house
 * (trim, doors, windows) between the two, then undoes it. It's plain maths: no AI, no credits.
 */

/** Where a point of the original lands in the staged photo, both 0 to 1: staged = scale * original + shift. */
export type Frame = { sx: number; sy: number; tx: number; ty: number };

export type Match = Frame & {
  /** Share of the house's patches that agree with this frame, 0 to 1. */
  agree: number;
  /** How many patches agree. */
  patches: number;
};

type Gray = { w: number; h: number; px: Float32Array };

const SAME: Frame = { sx: 1, sy: 1, tx: 0, ty: 0 };

async function gray(image: Buffer, w: number, h: number): Promise<Gray> {
  const raw = await sharp(image).rotate().removeAlpha().greyscale().resize(w, h, { fit: "fill" }).blur(0.6).raw().toBuffer();
  return { w, h, px: Float32Array.from(raw) };
}

function sample(g: Gray, x: number, y: number) {
  const x0 = Math.min(g.w - 2, Math.max(0, Math.floor(x)));
  const y0 = Math.min(g.h - 2, Math.max(0, Math.floor(y)));
  const fx = Math.min(1, Math.max(0, x - x0));
  const fy = Math.min(1, Math.max(0, y - y0));
  const i = y0 * g.w + x0;
  const top = g.px[i] * (1 - fx) + g.px[i + 1] * fx;
  const bottom = g.px[i + g.w] * (1 - fx) + g.px[i + g.w + 1] * fx;
  return top * (1 - fy) + bottom * fy;
}

/** Edge direction and strength at every pixel, with strong edges capped so no one edge dominates. */
function gradients(g: Gray) {
  const gx = new Float32Array(g.px.length);
  const gy = new Float32Array(g.px.length);
  for (let y = 1; y < g.h - 1; y++) {
    for (let x = 1; x < g.w - 1; x++) {
      const i = y * g.w + x;
      const dx = g.px[i + 1] - g.px[i - 1];
      const dy = g.px[i + g.w] - g.px[i - g.w];
      const k = 1 / (Math.hypot(dx, dy) + 12);
      gx[i] = dx * k;
      gy[i] = dy * k;
    }
  }
  return { gx, gy };
}

/** A rough first guess, from how well the edges line up at a small size. */
async function roughFrames(original: Buffer, staged: Buffer): Promise<Frame[]> {
  const N = 72;
  const a = gradients(await gray(original, N, N));
  const b = gradients(await gray(staged, N, N));
  const found: { f: Frame; score: number }[] = [];
  for (let sx = 0.68; sx <= 1.321; sx += 0.04) {
    for (let sy = 0.68; sy <= 1.321; sy += 0.04) {
      if (sx / sy > 1.36 || sy / sx > 1.36) continue;
      let best = { f: SAME, score: -1 };
      // Keep most of the original inside the staged photo.
      const reach = (s: number) => ({ from: Math.round(Math.min(0, 1 - s) * N - 6), to: Math.round(Math.max(0, 1 - s) * N + 6) });
      const rx = reach(sx);
      const ry = reach(sy);
      for (let oy = ry.from; oy <= ry.to; oy += 2) {
        for (let ox = rx.from; ox <= rx.to; ox += 2) {
          let dot = 0;
          let aa = 1e-6;
          let bb = 1e-6;
          for (let y = 1; y < N - 1; y += 2) {
            const v = Math.round(y * sy + oy);
            if (v < 1 || v >= N - 1) continue;
            for (let x = 1 + ((y >> 1) & 1); x < N - 1; x += 2) {
              const u = Math.round(x * sx + ox);
              if (u < 1 || u >= N - 1) continue;
              const i = y * N + x;
              const j = v * N + u;
              dot += a.gx[i] * b.gx[j] + a.gy[i] * b.gy[j];
              aa += a.gx[i] ** 2 + a.gy[i] ** 2;
              bb += b.gx[j] ** 2 + b.gy[j] ** 2;
            }
          }
          const score = dot / Math.sqrt(aa * bb);
          if (score > best.score) best = { f: { sx, sy, tx: ox / N, ty: oy / N }, score };
        }
      }
      found.push(best);
    }
  }
  found.sort((p, q) => q.score - p.score);
  return [SAME, ...found.slice(0, 8).map((x) => x.f)];
}

type Patch = { x: number; y: number };
const R = 9; // Patches are 19 pixels across.

/** The most detailed spot in each cell of a grid, so the patches cover the whole photo. */
function pickPatches(g: Gray): Patch[] {
  const { gx, gy } = gradients(g);
  const cell = 24;
  const out: Patch[] = [];
  for (let cy = R + 1; cy < g.h - R - 1; cy += cell) {
    for (let cx = R + 1; cx < g.w - R - 1; cx += cell) {
      let best: Patch | null = null;
      let most = 3;
      for (let y = cy; y < Math.min(cy + cell, g.h - R - 1); y += 4) {
        for (let x = cx; x < Math.min(cx + cell, g.w - R - 1); x += 4) {
          // Corners only: a plain edge can slide along itself and match anywhere.
          let xx = 0;
          let yy = 0;
          let xy = 0;
          for (let dy = -R; dy <= R; dy += 2) {
            for (let dx = -R; dx <= R; dx += 2) {
              const i = (y + dy) * g.w + x + dx;
              xx += gx[i] ** 2;
              yy += gy[i] ** 2;
              xy += gx[i] * gy[i];
            }
          }
          const corner = (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy ** 2);
          if (corner > most) {
            most = corner;
            best = { x, y };
          }
        }
      }
      if (best) out.push(best);
    }
  }
  return out;
}

/** Looks for one patch of the original in the staged photo, near where the frame says it should be. */
function findPatch(a: Gray, b: Gray, p: Patch, f: Frame, reach: number) {
  const size = ((2 * R) / 2 + 1) ** 2;
  const pa = new Float32Array(size);
  let mean = 0;
  let n = 0;
  for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) mean += pa[n++] = a.px[(p.y + dy) * a.w + p.x + dx];
  mean /= size;
  let va = 0;
  for (let i = 0; i < size; i++) va += (pa[i] -= mean) ** 2;

  const kx = (f.sx * b.w) / a.w;
  const ky = (f.sy * b.h) / a.h;
  const score = (ox: number, oy: number) => {
    const cx = p.x * kx + f.tx * b.w + ox;
    const cy = p.y * ky + f.ty * b.h + oy;
    if (cx - R * kx < 0 || cy - R * ky < 0 || cx + R * kx > b.w - 1 || cy + R * ky > b.h - 1) return -1;
    let sum = 0;
    let sq = 0;
    let dot = 0;
    let i = 0;
    for (let dy = -R; dy <= R; dy += 2) {
      for (let dx = -R; dx <= R; dx += 2) {
        const v = sample(b, cx + dx * kx, cy + dy * ky);
        sum += v;
        sq += v * v;
        dot += v * pa[i++];
      }
    }
    return dot / Math.sqrt(va * Math.max(1, sq - (sum * sum) / size));
  };
  let best = { s: -1, ox: 0, oy: 0 };
  const search = (x0: number, y0: number, r: number, step: number) => {
    for (let oy = y0 - r; oy <= y0 + r + 1e-6; oy += step) {
      for (let ox = x0 - r; ox <= x0 + r + 1e-6; ox += step) {
        const s = score(ox, oy);
        if (s > best.s) best = { s, ox, oy };
      }
    }
  };
  search(0, 0, reach, reach > 6 ? 2 : 1);
  if (reach > 6) search(best.ox, best.oy, 1, 1);
  search(best.ox, best.oy, 0.5, 0.25);
  if (best.s < 0.8) return null;
  return { u: f.sx * (p.x / a.w) + f.tx + best.ox / b.w, v: f.sy * (p.y / a.h) + f.ty + best.oy / b.h, x: p.x / a.w, y: p.y / a.h };
}

type Pair = { x: number; y: number; u: number; v: number };

function line(at: number[], to: number[]) {
  const n = at.length;
  const ma = at.reduce((p, c) => p + c, 0) / n;
  const mt = to.reduce((p, c) => p + c, 0) / n;
  let num = 0;
  let den = 1e-9;
  for (let i = 0; i < n; i++) {
    num += (at[i] - ma) * (to[i] - mt);
    den += (at[i] - ma) ** 2;
  }
  return { s: num / den, t: mt - (num / den) * ma };
}

function fit(pairs: Pair[]): Frame {
  const h = line(pairs.map((p) => p.x), pairs.map((p) => p.u));
  const v = line(pairs.map((p) => p.y), pairs.map((p) => p.v));
  return { sx: h.s, sy: v.s, tx: h.t, ty: v.t };
}

const miss = (f: Frame, p: Pair) => Math.hypot(f.sx * p.x + f.tx - p.u, f.sy * p.y + f.ty - p.v);

/** The frame most patches agree on. Furniture covers some of them, so the rest get outvoted. */
function vote(pairs: Pair[], slack: number): { f: Frame; inliers: Pair[] } | null {
  if (pairs.length < 8) return null;
  let best: Pair[] = [];
  // A small fixed random sequence, so the same photos always give the same answer.
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let k = 0; k < 600; k++) {
    const p = pairs[Math.floor(next() * pairs.length)];
    const q = pairs[Math.floor(next() * pairs.length)];
    if (Math.abs(p.x - q.x) < 0.15 || Math.abs(p.y - q.y) < 0.15) continue;
    const f = fit([p, q]);
    if (f.sx < 0.6 || f.sx > 1.5 || f.sy < 0.6 || f.sy > 1.5) continue;
    const inliers = pairs.filter((r) => miss(f, r) < slack);
    if (inliers.length > best.length) best = inliers;
  }
  if (best.length < 8) return null;
  const f = fit(best);
  const inliers = pairs.filter((r) => miss(f, r) < slack);
  return inliers.length < 8 ? null : { f: fit(inliers), inliers };
}

/** Finds how the staged photo's frame moved. Null if the two photos don't line up at all. */
export async function matchFrame(original: Buffer, staged: Buffer): Promise<Match | null> {
  const meta = await sharp(original).rotate().toBuffer({ resolveWithObject: true });
  const k = 560 / Math.max(meta.info.width, meta.info.height);
  const w = Math.round(meta.info.width * k);
  const h = Math.round(meta.info.height * k);
  const a = await gray(original, w, h);
  const b = await gray(staged, w, h);
  const patches = pickPatches(a);

  let best: Match | null = null;
  for (const start of await roughFrames(original, staged)) {
    let f = start;
    let result: { f: Frame; inliers: Pair[] } | null = null;
    for (const [reach, slack] of [
      [14, 0.02],
      [6, 0.012],
      [4, 0.012],
    ]) {
      const pairs = patches.map((p) => findPatch(a, b, p, f, reach)).filter((p): p is Pair => p !== null);
      result = vote(pairs, slack);
      if (!result) break;
      f = result.f;
    }
    if (!result) continue;
    // One stricter pass for photos that match closely. Ones where the model bent the room keep the looser answer.
    const loose = result;
    const tight = vote(loose.inliers, 0.004);
    if (tight && tight.inliers.length > loose.inliers.length * 0.6) f = tight.f;
    const agree = result.inliers.length / Math.max(1, patches.length);
    if (!best || agree > best.agree) best = { ...f, agree, patches: result.inliers.length };
    if (agree > 0.6) break;
  }
  return best && best.patches >= 15 && best.agree >= 0.12 ? best : null;
}

/** The furthest any corner of the frame moved, as a share of the photo. */
export function frameDrift(f: Frame) {
  return Math.max(Math.abs(f.tx), Math.abs(f.ty), Math.abs(f.sx + f.tx - 1), Math.abs(f.sy + f.ty - 1));
}

/** How much of the original's view the staged photo is missing, as a share of its width or height. */
export function frameGap(f: Frame) {
  const gap = (s: number, t: number) => Math.max(0, -t / s) + Math.max(0, (s + t - 1) / s);
  return Math.max(gap(f.sx, f.tx), gap(f.sy, f.ty));
}

/**
 * Crops and unstretches the staged photo back to the original's frame. If the model cut off a thin
 * strip at an edge, that strip is filled in from the original photo.
 */
export async function restoreFrame(original: Buffer, staged: Buffer, f: Frame): Promise<Buffer> {
  const src = await sharp(original).rotate().removeAlpha().toBuffer({ resolveWithObject: true });
  const gen = await sharp(staged).rotate().removeAlpha().toBuffer({ resolveWithObject: true });
  const GW = gen.info.width;
  const GH = gen.info.height;

  // The part of the staged photo that shows the original's view.
  const left = Math.max(0, Math.round(f.tx * GW));
  const top = Math.max(0, Math.round(f.ty * GH));
  const right = Math.min(GW, Math.round((f.sx + f.tx) * GW));
  const bottom = Math.min(GH, Math.round((f.sy + f.ty) * GH));

  // Keep the staged photo's detail, in the original's exact shape.
  const scale = Math.max((f.sx * GW) / src.info.width, (f.sy * GH) / src.info.height);
  const W = Math.round(src.info.width * scale);
  const H = Math.round(src.info.height * scale);
  const at = {
    x0: Math.max(0, Math.round(((left / GW - f.tx) / f.sx) * W)),
    y0: Math.max(0, Math.round(((top / GH - f.ty) / f.sy) * H)),
    x1: Math.min(W, Math.round(((right / GW - f.tx) / f.sx) * W)),
    y1: Math.min(H, Math.round(((bottom / GH - f.ty) / f.sy) * H)),
  };
  const w = at.x1 - at.x0;
  const h = at.y1 - at.y0;
  const part = sharp(gen.data).extract({ left, top, width: right - left, height: bottom - top }).resize(w, h, { fit: "fill" });
  if (w === W && h === H) return part.jpeg({ quality: 93 }).toBuffer();

  const pixels = await part.raw().toBuffer();
  const base = await sharp(src.data).resize(W, H, { fit: "fill" }).raw().toBuffer();
  const out = Buffer.alloc(W * H * 3);
  const soft = Math.max(8, Math.round(Math.min(W, H) * 0.02));
  const sides = { l: at.x0 > 0, r: at.x1 < W, t: at.y0 > 0, b: at.y1 < H };

  // Match the strip's brightness and colour to the staged photo right beside it.
  const band = soft * 2;
  const tone = [0, 1, 2].map((c) => {
    let s = 1;
    let o = 1;
    for (let y = at.y0; y < at.y1; y += 2) {
      for (let x = at.x0; x < at.x1; x += 2) {
        const near =
          (sides.l && x - at.x0 < band) || (sides.r && at.x1 - x < band) || (sides.t && y - at.y0 < band) || (sides.b && at.y1 - y < band);
        if (!near) continue;
        s += pixels[((y - at.y0) * w + (x - at.x0)) * 3 + c];
        o += base[(y * W + x) * 3 + c];
      }
    }
    return Math.min(1.25, Math.max(0.8, s / o));
  });

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const inside = x >= at.x0 && x < at.x1 && y >= at.y0 && y < at.y1;
      let mix = inside ? 1 : 0;
      if (inside) {
        if (sides.l) mix = Math.min(mix, (x - at.x0) / soft);
        if (sides.r) mix = Math.min(mix, (at.x1 - 1 - x) / soft);
        if (sides.t) mix = Math.min(mix, (y - at.y0) / soft);
        if (sides.b) mix = Math.min(mix, (at.y1 - 1 - y) / soft);
      }
      const j = inside ? ((y - at.y0) * w + (x - at.x0)) * 3 : 0;
      for (let c = 0; c < 3; c++) {
        const real = Math.min(255, base[i + c] * tone[c]);
        out[i + c] = Math.round(mix > 0 ? pixels[j + c] * mix + real * (1 - mix) : real);
      }
    }
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 93 }).toBuffer();
}

/* ---------- Giving the model a shape it can return ---------- */

const RATIOS = { "1:1": 1, "16:9": 16 / 9, "9:16": 9 / 16, "4:3": 4 / 3, "3:4": 3 / 4 } as const;
export type Ratio = keyof typeof RATIOS;

/** The shape to ask the model for: the closest one that every model supports. */
export function nearestRatio(width: number, height: number): Ratio {
  const off = (k: Ratio) => Math.abs(Math.log(RATIOS[k] / (width / height)));
  return (Object.keys(RATIOS) as Ratio[]).reduce((a, b) => (off(b) < off(a) ? b : a));
}

/**
 * Adds plain grey bars so the photo has the shape the model will return. Without them the model
 * stretches the room to fit. Null if the photo already has that shape.
 */
export async function padToRatio(image: Buffer, ratio: Ratio): Promise<Buffer | null> {
  const { data, info } = await sharp(image).rotate().removeAlpha().toBuffer({ resolveWithObject: true });
  const want = RATIOS[ratio];
  if (Math.abs(Math.log(info.width / info.height / want)) < 0.006) return null;
  const W = Math.max(info.width, Math.round(info.height * want));
  const H = Math.max(info.height, Math.round(info.width / want));
  const left = Math.floor((W - info.width) / 2);
  const top = Math.floor((H - info.height) / 2);
  return sharp(data)
    .extend({ left, right: W - info.width - left, top, bottom: H - info.height - top, background: "#808080" })
    .jpeg({ quality: 95 })
    .toBuffer();
}
