"use client";

import { useCallback, useId, useState } from "react";
import { addPhoto, getUploadSignature, type UploadedAsset } from "@/app/actions";
import styles from "./Uploader.module.css";

type ItemStatus = "waiting" | "uploading" | "sorting" | "done" | "unsorted" | "error";
type Item = { key: string; name: string; status: ItemStatus; progress: number; error?: string };

const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,image/tiff";
// Cloudinary's free plan accepts images up to 10 MB.
const MAX_BYTES = 10 * 1024 * 1024;
const PARALLEL = 3;

function uploadToCloudinary(
  file: File,
  sig: { url: string; fields: Record<string, string | number> },
  onProgress: (pct: number) => void,
): Promise<UploadedAsset> {
  return new Promise((resolve, reject) => {
    const body = new FormData();
    for (const [k, v] of Object.entries(sig.fields)) body.append(k, String(v));
    body.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", sig.url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let json: (UploadedAsset & { error?: { message?: string } }) | null = null;
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        /* handled below */
      }
      if (xhr.status >= 200 && xhr.status < 300 && json?.public_id) resolve(json);
      else reject(new Error(json?.error?.message ?? `Upload failed (${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
    xhr.send(body);
  });
}

const LABEL: Record<ItemStatus, string> = {
  waiting: "Waiting",
  uploading: "Uploading",
  sorting: "Sorting",
  done: "Sorted",
  unsorted: "Uploaded, needs sorting",
  error: "Failed",
};

export default function Uploader({ houseId, configured }: { houseId: string; configured: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputId = useId();

  const update = (key: string, patch: Partial<Item>) =>
    setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));

  const start = useCallback(
    async (files: File[]) => {
      const images = files.filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
      if (images.length === 0) return;
      const batch: { item: Item; file: File }[] = images.map((file) => ({
        file,
        item: {
          key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
          name: file.name,
          status: file.size > MAX_BYTES ? "error" : "waiting",
          progress: 0,
          error: file.size > MAX_BYTES ? "This file is over 10 MB. Export it smaller and try again." : undefined,
        },
      }));
      setItems((list) => [...batch.map((b) => b.item), ...list.filter((i) => i.status !== "done")]);

      const queue = batch.filter((b) => b.item.status === "waiting");
      const worker = async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          const { file, item } = next;
          try {
            update(item.key, { status: "uploading" });
            const sig = await getUploadSignature(houseId);
            const asset = await uploadToCloudinary(file, sig, (progress) => update(item.key, { progress }));
            update(item.key, { status: "sorting", progress: 100 });
            // Send only what Stagely stores; Cloudinary's reply also carries the API key.
            const result = await addPhoto(houseId, {
              public_id: asset.public_id,
              asset_id: asset.asset_id,
              secure_url: asset.secure_url,
              width: asset.width,
              height: asset.height,
              format: asset.format,
              bytes: asset.bytes,
              original_filename: asset.original_filename,
            });
            update(item.key, { status: result.sorted ? "done" : "unsorted" });
          } catch (e) {
            update(item.key, { status: "error", error: e instanceof Error ? e.message : "Upload failed." });
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker));
    },
    [houseId],
  );

  if (!configured) {
    return (
      <div className={styles.setup} role="status">
        <h2>Connect Cloudinary to upload photos</h2>
        <p>
          Open <code>stagely/.env.local</code>, set <code>CLOUDINARY_URL</code> to the API environment variable from
          your Cloudinary console (Settings, then API Keys), and restart <code>npm run dev</code>.
        </p>
      </div>
    );
  }

  const busy = items.some((i) => i.status === "waiting" || i.status === "uploading" || i.status === "sorting");

  return (
    <div>
      <div
        className={`${styles.drop} ${dragging ? styles.dragging : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          start(Array.from(e.dataTransfer.files));
        }}
      >
        <p className={styles.dropTitle}>Drop listing photos here</p>
        <p className={styles.dropHint}>JPEG, PNG, WebP or HEIC, up to 10 MB each. Stagely marks each one interior or exterior.</p>
        <label htmlFor={inputId} className="btn btn-quiet">
          Choose photos
        </label>
        <input
          id={inputId}
          type="file"
          accept={ACCEPT}
          multiple
          className="visually-hidden"
          onChange={(e) => {
            start(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      {items.length > 0 && (
        <div className={styles.progress} aria-live="polite">
          <div className={styles.progressHead}>
            <p>{busy ? "Uploading photos…" : "Upload finished"}</p>
            {!busy && (
              <button type="button" className={styles.clear} onClick={() => setItems([])}>
                Clear list
              </button>
            )}
          </div>
          <ul>
            {items.map((it) => (
              <li key={it.key} className={styles[it.status]}>
                <span className={styles.name}>{it.name}</span>
                <span className={styles.state}>
                  {it.status === "uploading" ? `${LABEL.uploading} ${it.progress}%` : LABEL[it.status]}
                  {it.error && <span className={styles.err}>{it.error}</span>}
                </span>
                {it.status === "uploading" && (
                  <span className={styles.bar} style={{ width: `${it.progress}%` }} aria-hidden />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
