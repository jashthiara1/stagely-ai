"use client";

import { useState, useTransition, type FormEvent } from "react";
import { cleanUpPhoto, deleteVersion, setActiveVersion, stagePhoto, suggestItems } from "@/app/actions";
import type { Space } from "@/db/schema";
import { MAX_STAGING_NOTES, STAGING_ROOMS, STYLES, type StyleId } from "@/lib/staging";
import styles from "./PhotoStudio.module.css";

export type StudioVersion = {
  id: string | null; // null = the original upload
  kind: "original" | "cleanup" | "staging";
  label: string;
  /** Under the label: what was removed, or the style it was staged in. */
  detail: string | null;
  parentId: string | null;
  width: number;
  height: number;
  thumb: string;
  large: string;
  full: string;
};

type Tool = "stage" | "cleanup";
type Quota = { used: number; remaining: number; limit: number };

const MAX_ITEMS = 6;

const COMMON: Record<"interior" | "exterior", string[]> = {
  interior: ["TV", "Bar stools", "Rug", "Boxes", "Countertop clutter", "Family photos", "Cords and cables", "Trash can", "Toys", "Shoes"],
  exterior: ["Trash bins", "Cars", "Garden hose", "Toys", "Yard signs", "Ladder", "Tarp", "Bikes"],
};

function listOf(items: string[]) {
  const lower = items.map((i) => i.toLowerCase());
  if (lower.length <= 1) return lower.join("");
  return `${lower.slice(0, -1).join(", ")} and ${lower.at(-1)}`;
}

export default function PhotoStudio({
  photoId,
  space,
  room: photoRoom,
  versions,
  activeId,
  configured,
}: {
  photoId: string;
  space: Space;
  room: string | null;
  versions: StudioVersion[];
  activeId: string | null;
  configured: boolean;
}) {
  const [tool, setTool] = useState<Tool>(space === "exterior" ? "cleanup" : "stage");
  const [selectedId, setSelectedId] = useState<string | null>(activeId);
  const selected = versions.find((v) => v.id === selectedId) ?? versions[0];
  const before = selected.id ? (versions.find((v) => v.id === selected.parentId) ?? versions[0]) : null;

  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState<{ title: string; time: string } | null>(null);
  const [running, startRunning] = useTransition();
  const [saving, startSaving] = useTransition();

  // Clean up
  const [items, setItems] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [suggested, setSuggested] = useState<string[] | null>(null);
  const [suggesting, startSuggesting] = useTransition();

  // Stage
  const [room, setRoom] = useState(photoRoom && STAGING_ROOMS.includes(photoRoom) ? photoRoom : "");
  const [styleId, setStyleId] = useState<StyleId | null>(null);
  const [notes, setNotes] = useState("");
  const [quota, setQuota] = useState<Quota | null>(null);

  const busy = running || suggesting || saving;
  const common = COMMON[space === "exterior" ? "exterior" : "interior"];
  const full = items.length >= MAX_ITEMS;

  const add = (name: string) => {
    const clean = name.replace(/\s+/g, " ").trim().slice(0, 40);
    if (!clean || full) return;
    if (items.some((i) => i.toLowerCase() === clean.toLowerCase())) return;
    setItems([...items, clean]);
    setError(null);
  };
  const remove = (name: string) => setItems(items.filter((i) => i !== name));
  const has = (name: string) => items.some((i) => i.toLowerCase() === name.toLowerCase());

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    add(draft);
    setDraft("");
  };

  const runCleanup = () => {
    if (items.length === 0) return;
    const list = items;
    setError(null);
    setWorking({ title: `Removing ${listOf(list)}`, time: "This usually takes 10 to 40 seconds." });
    startRunning(async () => {
      const res = await cleanUpPhoto(photoId, list, selected.id);
      setWorking(null);
      if (res.error) return setError(res.error);
      setItems([]);
      setSuggested(null);
      if (res.versionId) setSelectedId(res.versionId);
    });
  };

  const runStaging = () => {
    const style = STYLES.find((s) => s.id === styleId);
    if (!style || !room) return;
    setError(null);
    setWorking({
      title: `Staging the ${room.toLowerCase()} in ${style.name} style`,
      time: "This usually takes 20 to 60 seconds.",
    });
    startRunning(async () => {
      const res = await stagePhoto(photoId, { style: style.id, room, notes }, selected.id);
      setWorking(null);
      if (res.quota) setQuota(res.quota);
      if (res.error) return setError(res.error);
      if (res.versionId) setSelectedId(res.versionId);
    });
  };

  const findItems = () => {
    setError(null);
    startSuggesting(async () => {
      const res = await suggestItems(photoId, selected.id);
      if (res.error) setError(res.error);
      setSuggested(res.items);
    });
  };

  const switchTool = (t: Tool) => {
    setTool(t);
    setError(null);
  };

  return (
    <div className={styles.studio}>
      <div className={styles.stage}>
        <div
          className={styles.frame}
          style={{ aspectRatio: `${selected.width} / ${selected.height}` }}
          aria-busy={running}
        >
          {before ? (
            <Compare key={selected.id} before={before} after={selected} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={selected.large} alt={`${selected.label} photo`} className={styles.single} />
          )}
          {running && working && (
            <div className={styles.working} role="status">
              <span className={styles.scan} aria-hidden />
              <p>
                {working.title}
                <span>{working.time}</span>
              </p>
            </div>
          )}
        </div>

        <div className={styles.versionBar}>
          <ol className={styles.versions} aria-label="Versions">
            {versions.map((v) => {
              const isSelected = v.id === selected.id;
              const isActive = v.id === activeId;
              return (
                <li key={v.id ?? "original"}>
                  <button
                    type="button"
                    className={`${styles.version} ${isSelected ? styles.versionOn : ""}`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedId(v.id);
                      setSuggested(null);
                    }}
                    disabled={running}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={v.thumb} alt="" loading="lazy" />
                    <span className={styles.versionLabel}>
                      {v.label}
                      {isActive && <span className={styles.inGallery}>In gallery</span>}
                    </span>
                    {v.detail && <span className={styles.versionItems}>{v.detail}</span>}
                  </button>
                </li>
              );
            })}
          </ol>
          <div className={styles.versionActions}>
            {selected.id !== activeId && (
              <button
                type="button"
                className="btn btn-quiet"
                disabled={busy}
                onClick={() => startSaving(() => setActiveVersion(photoId, selected.id))}
              >
                Show this version in the gallery
              </button>
            )}
            <a href={selected.full} target="_blank" rel="noreferrer" className="btn btn-quiet">
              Open full size
            </a>
            {selected.id && (
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={() => {
                  if (!confirm(`Delete ${selected.label}? It's removed from Stagely and from your Cloudinary account.`))
                    return;
                  const id = selected.id!;
                  setSelectedId(selected.parentId);
                  startSaving(() => deleteVersion(id));
                }}
              >
                Delete {selected.label.toLowerCase()}
              </button>
            )}
          </div>
        </div>
      </div>

      <aside className={styles.panel} aria-label="Edit this photo">
        <div className={styles.tabs} role="group" aria-label="Tool">
          {(["stage", "cleanup"] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tool === t}
              className={tool === t ? styles.tabOn : undefined}
              onClick={() => switchTool(t)}
              disabled={running}
            >
              {t === "stage" ? "Stage" : "Clean up"}
            </button>
          ))}
        </div>

        <p className={styles.from}>
          Starts from <strong>{selected.label.toLowerCase()}</strong>. The original is never changed.
        </p>

        {!configured ? (
          <p className={styles.notice}>
            Connect Cloudinary to edit photos. Add CLOUDINARY_URL to stagely/.env.local and restart the app.
          </p>
        ) : tool === "stage" ? (
          space === "exterior" ? (
            <p className={styles.notice}>
              Staging is for interior photos. Dusk shots for exteriors come in a later step. You can still clean up
              this photo.
            </p>
          ) : (
            <>
              {selected.kind === "staging" && (
                <p className={styles.hint}>
                  This version is already staged. Staging it again adds to what’s there; to restage, pick an earlier
                  version first.
                </p>
              )}

              <div className={styles.field}>
                <label htmlFor="stage-room">Room</label>
                <select
                  id="stage-room"
                  className="input"
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  disabled={running}
                >
                  <option value="">Choose the room…</option>
                  {STAGING_ROOMS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <fieldset className={styles.styleSet} disabled={running}>
                <legend>Style</legend>
                <div className={styles.styleGrid}>
                  {STYLES.map((s) => (
                    <label key={s.id} className={`${styles.styleCard} ${styleId === s.id ? styles.styleOn : ""}`}>
                      <input
                        type="radio"
                        name="style"
                        value={s.id}
                        checked={styleId === s.id}
                        onChange={() => setStyleId(s.id)}
                        className="visually-hidden"
                      />
                      <span className={styles.swatch} aria-hidden>
                        {s.swatch.map((c) => (
                          <span key={c} style={{ background: c }} />
                        ))}
                      </span>
                      <span className={styles.styleName}>{s.name}</span>
                      <span className={styles.styleBlurb}>{s.blurb}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className={styles.field}>
                <label htmlFor="stage-notes">
                  Anything specific? <span className={styles.optional}>Optional</span>
                </label>
                <textarea
                  id="stage-notes"
                  className="input"
                  rows={2}
                  maxLength={MAX_STAGING_NOTES}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="For example: a queen bed facing the window"
                  disabled={running}
                />
              </div>

              {error && (
                <p className={styles.error} role="alert">
                  {error}
                </p>
              )}

              <button
                type="button"
                className={`btn btn-primary ${styles.run}`}
                onClick={runStaging}
                disabled={!room || !styleId || busy}
              >
                {running ? "Staging…" : "Stage room"}
              </button>
              <p className={styles.hint}>
                Uses Cloudinary image generation credits.
                {quota && ` That one used ${quota.used}; ${quota.remaining} of ${quota.limit} left this month.`}
              </p>
            </>
          )
        ) : (
          <>
            <form onSubmit={onAdd} className={styles.addRow}>
              <label htmlFor="item" className="visually-hidden">
                Something to remove
              </label>
              <input
                id="item"
                className="input"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Name an object, like the TV"
                maxLength={40}
                disabled={full || running}
                autoComplete="off"
              />
              <button type="submit" className="btn btn-quiet" disabled={!draft.trim() || full || running}>
                Add
              </button>
            </form>

            {items.length > 0 ? (
              <ul className={styles.chosen} aria-label="Will be removed">
                {items.map((i) => (
                  <li key={i}>
                    {i}
                    <button type="button" onClick={() => remove(i)} aria-label={`Keep ${i}`} disabled={running}>
                      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
                        <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.empty}>Nothing chosen yet. Name an object, pick one below, or let Stagely look.</p>
            )}
            {full && <p className={styles.hint}>That’s the most for one clean up. Run it, then clean up again.</p>}

            <div className={styles.pickGroup}>
              <div className={styles.pickHead}>
                <h3>In this photo</h3>
                <button type="button" className={styles.link} onClick={findItems} disabled={busy}>
                  {suggesting ? "Looking…" : suggested ? "Look again" : "Find items"}
                </button>
              </div>
              {suggested === null ? (
                <p className={styles.hint}>Stagely can look at the photo and list things you might remove.</p>
              ) : suggested.length === 0 ? (
                <p className={styles.hint}>Stagely didn’t find anything obvious to remove.</p>
              ) : (
                <Picks names={suggested} has={has} add={add} remove={remove} disabled={running} />
              )}
            </div>

            <div className={styles.pickGroup}>
              <h3>Common</h3>
              <Picks names={common} has={has} add={add} remove={remove} disabled={running} />
            </div>

            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}

            <button
              type="button"
              className={`btn btn-primary ${styles.run}`}
              onClick={runCleanup}
              disabled={items.length === 0 || busy}
            >
              {running
                ? "Removing…"
                : items.length === 0
                  ? "Remove items"
                  : `Remove ${items.length} item${items.length === 1 ? "" : "s"}`}
            </button>
          </>
        )}
      </aside>
    </div>
  );
}

function Picks({
  names,
  has,
  add,
  remove,
  disabled,
}: {
  names: string[];
  has: (n: string) => boolean;
  add: (n: string) => void;
  remove: (n: string) => void;
  disabled: boolean;
}) {
  return (
    <ul className={styles.picks}>
      {names.map((n) => {
        const on = has(n);
        return (
          <li key={n}>
            <button
              type="button"
              aria-pressed={on}
              className={on ? styles.pickOn : undefined}
              onClick={() => (on ? remove(n) : add(n))}
              disabled={disabled}
            >
              {n}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Before and after, one over the other, with a handle to drag between them. */
function Compare({ before, after }: { before: StudioVersion; after: StudioVersion }) {
  const [pos, setPos] = useState(50);
  const alt =
    after.kind === "staging"
      ? `${after.label}, virtually staged${after.detail ? ` in ${after.detail} style` : ""}`
      : `${after.label}${after.detail ? `, with ${after.detail} removed` : ""}`;
  return (
    <div className={styles.compare} style={{ ["--pos" as string]: `${pos}%` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={after.large} alt={alt} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={before.large} alt="" className={styles.before} />
      <span className={styles.divider} aria-hidden>
        <span className={styles.knob} />
      </span>
      <span className={`${styles.tag} ${styles.tagBefore}`} aria-hidden>
        Before
      </span>
      <span className={`${styles.tag} ${styles.tagAfter}`} aria-hidden>
        After
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label="Slide to compare before and after"
        className={styles.range}
      />
    </div>
  );
}
