"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { deletePhoto, setPhotoRoom, setPhotoSpace } from "@/app/actions";
import type { Space } from "@/db/schema";
import styles from "./PhotoCard.module.css";

export type PhotoView = {
  id: string;
  space: Space;
  room: string | null;
  spaceSource: "ai" | "user" | null;
  filename: string | null;
  width: number;
  height: number;
  thumb: string;
  large: string;
  original: string;
  /** Set when the gallery shows an edited version: the tag on the photo and its tooltip. */
  edit: { tag: string; detail: string } | null;
  editHref: string;
};

type Rooms = { interior: readonly string[]; exterior: readonly string[] };

export default function PhotoCard({ photo, rooms }: { photo: PhotoView; rooms: Rooms }) {
  const [pending, startTransition] = useTransition();
  const [view, setOptimistic] = useOptimistic(
    { space: photo.space, room: photo.room },
    (cur, patch: Partial<{ space: Space; room: string | null }>) => ({ ...cur, ...patch }),
  );
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Only fetch the large image once the viewer has been opened.
  const [viewed, setViewed] = useState(false);
  const label = photo.room ?? photo.filename ?? "Listing photo";

  const choose = (space: Space) => {
    if (space === view.space) return;
    startTransition(async () => {
      setOptimistic({ space });
      await setPhotoSpace(photo.id, space);
    });
  };

  const roomOptions = view.space === "unsorted" ? [] : rooms[view.space];

  return (
    <article className={`${styles.card} ${pending ? styles.pending : ""}`}>
      <button
        type="button"
        className={styles.thumb}
        onClick={() => {
          setViewed(true);
          dialogRef.current?.showModal();
        }}
        aria-label={`View ${label} larger`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.thumb} alt="" loading="lazy" />
        {photo.edit && (
          <span className={styles.cleaned} title={photo.edit.detail}>
            {photo.edit.tag}
          </span>
        )}
      </button>

      <div className={styles.controls}>
        <div className={styles.toggle} role="group" aria-label="Where was this taken?">
          {(["interior", "exterior"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={view.space === s}
              onClick={() => choose(s)}
              className={view.space === s ? styles.on : undefined}
            >
              {s === "interior" ? "Interior" : "Exterior"}
            </button>
          ))}
        </div>

        <div className={styles.row}>
          {view.space !== "unsorted" ? (
            <label className={styles.room}>
              <span className="visually-hidden">Room</span>
              <select
                value={view.room ?? ""}
                onChange={(e) => {
                  const room = e.target.value;
                  startTransition(async () => {
                    setOptimistic({ room: room || null });
                    await setPhotoRoom(photo.id, room);
                  });
                }}
              >
                <option value="">Choose room…</option>
                {roomOptions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className={styles.unsortedNote}>Pick interior or exterior</span>
          )}
          <Link href={photo.editHref} className={styles.edit}>
            Edit
          </Link>
          <button
            type="button"
            className={styles.delete}
            aria-label={`Delete ${label}`}
            title="Delete photo"
            onClick={() => {
              if (!confirm("Delete this photo? It's removed from Stagely and from your Cloudinary account.")) return;
              startTransition(async () => {
                await deletePhoto(photo.id);
              });
            }}
          >
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
              <path
                d="M7.5 3.5h5M4 6h12M5.5 6l.7 9.1a1.5 1.5 0 0 0 1.5 1.4h4.6a1.5 1.5 0 0 0 1.5-1.4L14.5 6M8.5 9v4.5M11.5 9v4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
        {photo.spaceSource === "ai" && view.space === photo.space && (
          <p className={styles.source}>Marked by Stagely. Change it if it’s wrong.</p>
        )}
      </div>

      <dialog
        ref={dialogRef}
        className={styles.viewer}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        aria-label={label}
      >
        <div className={styles.viewerBar}>
          <span>
            {label}
            <span className={styles.dims}>
              {photo.width} × {photo.height}
            </span>
          </span>
          <span className={styles.viewerActions}>
            <a href={photo.original} target="_blank" rel="noreferrer">
              Open original
            </a>
            <button type="button" onClick={() => dialogRef.current?.close()}>
              Close
            </button>
          </span>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {viewed && <img src={photo.large} alt={label} />}
      </dialog>
    </article>
  );
}
