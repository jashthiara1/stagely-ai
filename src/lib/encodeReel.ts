import { drawReel, REEL, type Reel, type ReelImage } from "./reel";

/** Draws every frame and packs them into a video file, all in the browser. */
export async function encodeReel(
  reel: Reel,
  images: Map<string, ReelImage>,
  font: string,
  onProgress: (fraction: number) => void,
  cancelled: () => boolean,
): Promise<{ file: Blob; extension: "mp4" | "webm" } | null> {
  // Loaded only when someone makes a video.
  const m = await import("mediabunny");
  const size = { width: REEL.width, height: REEL.height, quality: m.QUALITY_HIGH };
  const h264 = await m.getFirstEncodableVideoCodec(["avc"], size);
  // Browsers without H.264 make a WebM; Cloudinary turns it into an MP4 for download.
  const codec = h264 ?? (await m.getFirstEncodableVideoCodec(["vp9", "vp8"], size));
  if (!codec) throw new Error("This browser can't make videos. Open Stagely in Chrome, Edge or Safari.");

  const canvas = document.createElement("canvas");
  const layer = document.createElement("canvas");
  for (const c of [canvas, layer]) {
    c.width = REEL.width;
    c.height = REEL.height;
  }
  const target = new m.BufferTarget();
  const output = new m.Output({
    format: h264 ? new m.Mp4OutputFormat({ fastStart: "in-memory" }) : new m.WebMOutputFormat(),
    target,
  });
  const source = new m.CanvasSource(canvas, { codec, quality: m.QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: REEL.fps });
  await output.start();

  const frames = Math.round(reel.duration * REEL.fps);
  for (let i = 0; i < frames; i++) {
    if (cancelled()) {
      await output.cancel();
      return null;
    }
    drawReel(canvas, layer, reel, i / REEL.fps, images, font);
    await source.add(i / REEL.fps, 1 / REEL.fps);
    if (i % 10 === 0) {
      onProgress(i / frames);
      // Let the page repaint between batches.
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  await output.finalize();
  onProgress(1);
  if (!target.buffer) throw new Error("The video came out empty. Try again.");
  return {
    file: new Blob([target.buffer], { type: h264 ? "video/mp4" : "video/webm" }),
    extension: h264 ? "mp4" : "webm",
  };
}
