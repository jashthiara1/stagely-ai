"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { deleteVideo, getVideoSignature, saveVideo } from "@/app/actions";
import {
  buildReel,
  drawReel,
  MAX_REEL_ROOMS,
  MAX_REEL_TEXT,
  REEL,
  type ReelImage,
  type ReelPace,
  type ReelShot,
} from "@/lib/reel";
import { encodeReel } from "@/lib/encodeReel";
import styles from "./ReelStudio.module.css";

export type StudioShot = ReelShot & { thumb: string };
export type StudioVideo = {
  id: string;
  title: string;
  rooms: number;
  duration: number;
  url: string;
  download: string;
};

async function loadImage(src: string): Promise<ReelImage> {
  const img = new Image();
  // Cloudinary allows this, and the video can't be recorded without it.
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  return { source: img, width: img.naturalWidth, height: img.naturalHeight };
}

/** The app's own font, loaded in the weights the video uses. */
async function reelFont() {
  const family = getComputedStyle(document.body).fontFamily;
  await Promise.all([document.fonts.load(`600 80px ${family}`), document.fonts.load(`500 40px ${family}`)]).catch(
    () => undefined,
  );
  return family;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function ReelStudio({
  houseId,
  address,
  city,
  rooms,
  exteriors,
  videos,
  configured,
}: {
  houseId: string;
  address: string;
  city: string | null;
  rooms: StudioShot[];
  exteriors: StudioShot[];
  videos: StudioVideo[];
  configured: boolean;
}) {
  const [order, setOrder] = useState(() => rooms.map((r) => r.id));
  const [off, setOff] = useState<string[]>(() => rooms.slice(MAX_REEL_ROOMS).map((r) => r.id));
  const [openingId, setOpeningId] = useState(() => (exteriors.find((e) => e.before) ?? exteriors[0])?.id ?? "");
  const [title, setTitle] = useState(address.slice(0, MAX_REEL_TEXT));
  const [subtitle, setSubtitle] = useState((city ?? "").slice(0, MAX_REEL_TEXT));
  const [closing, setClosing] = useState("");
  const [pace, setPace] = useState<ReelPace>("quick");
  const [reveal, setReveal] = useState(true);

  const [images, setImages] = useState<Map<string, ReelImage>>(() => new Map());
  const [font, setFont] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(1.6);

  const [progress, setProgress] = useState<{ step: "drawing" | "uploading"; done: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [deleting, startDeleting] = useTransition();
  const cancelRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLCanvasElement | null>(null);

  const ordered = order.flatMap((id) => rooms.find((r) => r.id === id) ?? []);
  const reel = useMemo(
    () =>
      buildReel({
        opening: exteriors.find((e) => e.id === openingId) ?? null,
        rooms: order.filter((id) => !off.includes(id)).flatMap((id) => rooms.find((r) => r.id === id) ?? []),
        title: title.trim() || address,
        subtitle: subtitle.trim(),
        closing: closing.trim(),
        pace,
        reveal,
      }),
    [exteriors, rooms, openingId, order, off, title, address, subtitle, closing, pace, reveal],
  );
  const chosenCount = ordered.filter((r) => !off.includes(r.id)).length;
  const loaded = font !== null && reel.images.every((src) => images.has(src));
  const at = Math.min(time, reel.duration);
  const ended = at >= reel.duration;
  const isPlaying = playing && !ended;
  const busy = progress !== null;

  useEffect(() => {
    let stale = false;
    reelFont().then((f) => {
      if (!stale) setFont(f);
    });
    return () => {
      stale = true;
    };
  }, []);

  // Load whichever photos this cut needs and doesn't have yet.
  const missing = reel.images.filter((src) => !images.has(src)).join("\n");
  useEffect(() => {
    if (!missing) return;
    let stale = false;
    Promise.all(missing.split("\n").map(async (src) => [src, await loadImage(src)] as const))
      .then((list) => {
        if (!stale) setImages((cur) => new Map([...cur, ...list]));
      })
      .catch(() => {
        if (!stale) setFailed(true);
      });
    return () => {
      stale = true;
    };
  }, [missing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loaded || !font) return;
    layerRef.current ??= document.createElement("canvas");
    const layer = layerRef.current;
    if (layer.width !== canvas.width || layer.height !== canvas.height) {
      layer.width = canvas.width;
      layer.height = canvas.height;
    }
    drawReel(canvas, layer, reel, at, images, font);
  }, [reel, at, images, font, loaded]);

  useEffect(() => {
    if (!isPlaying || !loaded) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const step = Math.max(0, now - last) / 1000;
      last = now;
      setTime((t) => Math.min(t + step, reel.duration));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, loaded, reel.duration]);

  const togglePlay = () => {
    if (isPlaying) return setPlaying(false);
    if (ended) setTime(0);
    setPlaying(true);
  };

  const move = (id: string, by: -1 | 1) => {
    const i = order.indexOf(id);
    const j = i + by;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    setOrder(next);
  };

  const make = async () => {
    if (!font) return;
    setPlaying(false);
    setError(null);
    setSaved(null);
    cancelRef.current = false;
    setProgress({ step: "drawing", done: 0 });
    try {
      const made = await encodeReel(
        reel,
        images,
        font,
        (done) => setProgress({ step: "drawing", done }),
        () => cancelRef.current,
      );
      if (made) {
        setProgress({ step: "uploading", done: 1 });
        const sig = await getVideoSignature(houseId);
        const body = new FormData();
        for (const [k, v] of Object.entries(sig.fields)) body.append(k, String(v));
        body.append("file", made.file, `listing-video.${made.extension}`);
        const res = await fetch(sig.url, { method: "POST", body });
        const asset = await res.json().catch(() => null);
        if (!res.ok || !asset?.public_id) {
          throw new Error(asset?.error?.message ?? "The upload to Cloudinary failed. Try again.");
        }
        const result = await saveVideo(houseId, {
          public_id: asset.public_id,
          secure_url: asset.secure_url,
          format: asset.format,
          duration: asset.duration ?? reel.duration,
          bytes: asset.bytes,
          title: title.trim() || address,
          rooms: chosenCount,
        });
        if (result.error) throw new Error(result.error);
        setSaved(result.id ?? null);
      }
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "The video couldn't be made. Try again.");
    }
    setProgress(null);
  };

  if (rooms.length === 0) {
    return (
      <div className={styles.empty}>
        <h2>Stage a room first</h2>
        <p>
          The video shows each room empty, then furnished. Open an interior photo, choose Edit and stage it, then come
          back here.
        </p>
        <Link href={`/houses/${houseId}`} className="btn btn-primary">
          Go to photos
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.studio}>
      <div className={styles.viewer}>
        <div className={styles.phone}>
          <canvas
            ref={canvasRef}
            width={REEL.width / 2}
            height={REEL.height / 2}
            role="img"
            aria-label="Video preview"
          />
          {!loaded && (
            <p className={styles.loading} role="status">
              {failed ? "The photos couldn’t load. Check your connection and reload the page." : "Loading photos…"}
            </p>
          )}
          {loaded && !busy && (
            <button
              type="button"
              className={`${styles.play} ${isPlaying ? styles.playOn : ""}`}
              onClick={togglePlay}
              aria-label={isPlaying ? "Pause preview" : "Play preview"}
            >
              <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden>
                {isPlaying ? (
                  <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
                ) : (
                  <path d="M8 5l11 7-11 7z" fill="currentColor" />
                )}
              </svg>
            </button>
          )}
        </div>
        <div className={styles.scrub}>
          <input
            type="range"
            min={0}
            max={reel.duration}
            step={0.05}
            value={at}
            onChange={(e) => {
              setPlaying(false);
              setTime(Number(e.target.value));
            }}
            disabled={!loaded || busy}
            aria-label="Position in the video"
            aria-valuetext={clock(at)}
          />
          <span>
            {clock(at)} / {clock(Math.round(reel.duration))}
          </span>
        </div>
      </div>

      <section className={styles.panel} aria-label="Video settings">
        <fieldset disabled={busy} className={styles.group}>
          <legend>Rooms</legend>
          <ol className={styles.rooms}>
            {ordered.map((r, i) => {
              const on = !off.includes(r.id);
              return (
                <li key={r.id} className={on ? undefined : styles.roomOff}>
                  <label>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && chosenCount >= MAX_REEL_ROOMS}
                      onChange={() => setOff(on ? [...off, r.id] : off.filter((x) => x !== r.id))}
                    />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.thumb} alt="" width={48} height={48} />
                    <span>
                      {r.label}
                      {r.detail && <span className={styles.detail}>{r.detail}</span>}
                    </span>
                  </label>
                  <span className={styles.moves}>
                    {([-1, 1] as const).map((by) => (
                      <button
                        key={by}
                        type="button"
                        onClick={() => move(r.id, by)}
                        disabled={by < 0 ? i === 0 : i === ordered.length - 1}
                        aria-label={`Move ${r.label} ${by < 0 ? "earlier" : "later"}`}
                      >
                        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
                          <path
                            d={by < 0 ? "M4 10l4-4 4 4" : "M4 6l4 4 4-4"}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                          />
                        </svg>
                      </button>
                    ))}
                  </span>
                </li>
              );
            })}
          </ol>
          <label className={styles.check}>
            <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
            Show each room empty first
          </label>
        </fieldset>

        <div className={styles.field}>
          <label htmlFor="opening">Opening shot</label>
          <select
            id="opening"
            className="input"
            value={openingId}
            onChange={(e) => setOpeningId(e.target.value)}
            disabled={busy}
          >
            {exteriors.map((e) => (
              <option key={e.id} value={e.id}>
                {e.label}
                {e.detail ? `, ${e.detail.toLowerCase()}` : ""}
              </option>
            ))}
            <option value="">First staged room</option>
          </select>
        </div>

        <div className={styles.field}>
          <label htmlFor="title">Headline</label>
          <input
            id="title"
            className="input"
            value={title}
            maxLength={MAX_REEL_TEXT}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={address}
            disabled={busy}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="subtitle">
            Line under it <span>Optional</span>
          </label>
          <input
            id="subtitle"
            className="input"
            value={subtitle}
            maxLength={MAX_REEL_TEXT}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="City, or beds and baths"
            disabled={busy}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="closing">
            Closing message <span>Optional</span>
          </label>
          <input
            id="closing"
            className="input"
            value={closing}
            maxLength={MAX_REEL_TEXT}
            onChange={(e) => setClosing(e.target.value)}
            placeholder="Open house Saturday, 1 to 3"
            disabled={busy}
          />
        </div>

        <div className={styles.pace} role="group" aria-label="Pace">
          {(["quick", "relaxed"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={pace === p}
              className={pace === p ? styles.paceOn : undefined}
              onClick={() => setPace(p)}
              disabled={busy}
            >
              {p === "quick" ? "Quick" : "Relaxed"}
            </button>
          ))}
        </div>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        {!configured ? (
          <p className={styles.hint}>
            Connect Cloudinary to save videos. Add CLOUDINARY_URL to stagely/.env.local and restart the app.
          </p>
        ) : progress ? (
          <div className={styles.progress} role="status">
            <progress value={progress.step === "drawing" ? progress.done : undefined} max={1} />
            <span>
              {progress.step === "drawing"
                ? `Making the video, ${Math.round(progress.done * 100)}%. Keep this page open.`
                : "Saving to Cloudinary…"}
            </span>
            {progress.step === "drawing" && (
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  cancelRef.current = true;
                }}
              >
                Cancel
              </button>
            )}
          </div>
        ) : (
          <>
            <button
              type="button"
              className={`btn btn-primary ${styles.run}`}
              onClick={make}
              disabled={!loaded || chosenCount === 0}
            >
              Make video
            </button>
            <p className={styles.hint}>
              {chosenCount === 0
                ? "Choose at least one room."
                : `About ${Math.round(reel.duration)} seconds, without sound. Add music when you post it.`}
            </p>
          </>
        )}
      </section>

      {videos.length > 0 && (
        <section className={styles.saved} aria-labelledby="saved-title">
          <h2 id="saved-title">Saved videos</h2>
          <ul>
            {videos.map((v) => (
              <li key={v.id} className={v.id === saved ? styles.fresh : undefined}>
                <video src={`${v.url}#t=1.6`} controls playsInline preload="metadata" aria-label={v.title} />
                <div>
                  <strong>{v.title}</strong>
                  <span className={styles.detail}>
                    {Math.round(v.duration)} seconds, {v.rooms} room{v.rooms === 1 ? "" : "s"}
                  </span>
                  <div className={styles.savedActions}>
                    <a href={v.download} className="btn btn-quiet">
                      Download
                    </a>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={deleting}
                      onClick={() => {
                        if (!confirm("Delete this video? It's removed from Stagely and from your Cloudinary account."))
                          return;
                        startDeleting(() => deleteVideo(v.id));
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
