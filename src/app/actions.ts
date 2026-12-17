"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { getDb, schema } from "@/db";
import type { Space } from "@/db/schema";
import { prepare, relight, timeNear, type Scene } from "@/lib/daylight";
import {
  cleanItemNames,
  deleteAsset,
  fetchForRelight,
  houseFolder,
  photoUrl,
  removeObjects,
  ROOMS,
  signUpload,
  skyMaskUrl,
  uploadEdit,
  videoFolder,
} from "@/lib/cloudinary";
import { classifyPhoto, findLights, suggestClutter } from "@/lib/claude";
import type { GenerationQuota } from "@/lib/cloudinary";
import { stageRoom } from "@/lib/stageRoom";
import { MAX_STAGING_NOTES, STAGING_ROOMS, stagingPrompt, styleById } from "@/lib/staging";

// Single-user local MVP: there are no accounts yet, so these actions don't check a user.
// Add an auth check to every action here when login is added.

function changed(houseId?: string, photoId?: string) {
  revalidatePath("/houses");
  if (houseId) revalidatePath(`/houses/${houseId}`);
  if (houseId && photoId) revalidatePath(`/houses/${houseId}/photos/${photoId}`);
}

/** Removes the Cloudinary copies of every edited version of these photos. */
async function deleteVersionAssets(photoIds: string[]) {
  if (photoIds.length === 0) return;
  const db = await getDb();
  const versions = await db
    .select({ publicId: schema.photoVersions.publicId })
    .from(schema.photoVersions)
    .where(inArray(schema.photoVersions.photoId, photoIds));
  for (const v of versions) {
    await deleteAsset(v.publicId).catch((e) => console.warn("[stagely] delete failed", e));
  }
}

export type CreateHouseState = { error?: string };

export async function createHouse(
  _prev: CreateHouseState,
  formData: FormData,
): Promise<CreateHouseState> {
  const address = String(formData.get("address") ?? "").trim();
  const city = String(formData.get("city") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  if (!address) return { error: "Enter the street address." };
  if (address.length > 200) return { error: "Keep the address under 200 characters." };

  const db = await getDb();
  const id = randomUUID().slice(0, 8);
  await db.insert(schema.houses).values({
    id,
    address,
    city: city || null,
    notes: notes || null,
    createdAt: new Date(),
  });
  changed();
  redirect(`/houses/${id}`);
}

export async function deleteHouse(houseId: string) {
  const db = await getDb();
  const photos = await db
    .select({ id: schema.photos.id, publicId: schema.photos.publicId })
    .from(schema.photos)
    .where(eq(schema.photos.houseId, houseId));
  await deleteVersionAssets(photos.map((p) => p.id));
  for (const p of photos) {
    await deleteAsset(p.publicId).catch((e) => console.warn("[stagely] delete failed", e));
  }
  const videos = await db.select().from(schema.videos).where(eq(schema.videos.houseId, houseId));
  for (const v of videos) {
    await deleteAsset(v.publicId, "video").catch((e) => console.warn("[stagely] delete failed", e));
  }
  await db.delete(schema.videos).where(eq(schema.videos.houseId, houseId));
  await db.delete(schema.photos).where(eq(schema.photos.houseId, houseId));
  await db.delete(schema.houses).where(eq(schema.houses.id, houseId));
  changed();
  redirect("/houses");
}

export async function getUploadSignature(houseId: string) {
  const db = await getDb();
  const house = await db.query.houses.findFirst({ where: eq(schema.houses.id, houseId) });
  if (!house) throw new Error("That house no longer exists.");
  return signUpload(houseId);
}

export type UploadedAsset = {
  public_id: string;
  asset_id: string;
  secure_url: string;
  width: number;
  height: number;
  format?: string;
  bytes?: number;
  original_filename?: string;
};

/** Saves a photo the browser just uploaded, then asks Claude to sort it. */
export async function addPhoto(houseId: string, asset: UploadedAsset) {
  if (!asset.public_id.startsWith(houseFolder(houseId) + "/")) {
    throw new Error("That upload doesn't belong to this house.");
  }
  const db = await getDb();
  const id = randomUUID();
  await db.insert(schema.photos).values({
    id,
    houseId,
    publicId: asset.public_id,
    assetId: asset.asset_id,
    secureUrl: asset.secure_url,
    width: asset.width,
    height: asset.height,
    format: asset.format ?? null,
    bytes: asset.bytes ?? null,
    originalFilename: asset.original_filename ?? null,
    space: "unsorted",
    createdAt: new Date(),
  });

  let sorted: { space: Space; room: string | null } | null = null;
  try {
    sorted = await classifyPhoto({ publicId: asset.public_id, secureUrl: asset.secure_url });
  } catch (e) {
    console.warn("[stagely] sorting failed", e);
  }
  if (sorted) {
    // Don't overwrite a choice the user made while sorting was running.
    const current = await db.query.photos.findFirst({ where: eq(schema.photos.id, id) });
    if (current && current.spaceSource !== "user") {
      await db
        .update(schema.photos)
        .set({ space: sorted.space, room: sorted.room, spaceSource: "ai" })
        .where(eq(schema.photos.id, id));
    }
  }
  changed(houseId);
  return { id, sorted: Boolean(sorted) };
}

export async function setPhotoSpace(photoId: string, space: Space) {
  if (!["interior", "exterior", "unsorted"].includes(space)) throw new Error("Unknown space.");
  const db = await getDb();
  const photo = await db.query.photos.findFirst({ where: eq(schema.photos.id, photoId) });
  if (!photo) return;
  const roomStillFits =
    photo.room && space !== "unsorted" && (ROOMS[space] as readonly string[]).includes(photo.room);
  await db
    .update(schema.photos)
    .set({ space, spaceSource: "user", room: roomStillFits ? photo.room : null })
    .where(eq(schema.photos.id, photoId));
  changed(photo.houseId);
}

export async function setPhotoRoom(photoId: string, room: string) {
  const db = await getDb();
  const photo = await db.query.photos.findFirst({ where: eq(schema.photos.id, photoId) });
  if (!photo) return;
  const all: readonly string[] = [...ROOMS.interior, ...ROOMS.exterior];
  await db
    .update(schema.photos)
    .set({ room: all.includes(room) ? room : null })
    .where(eq(schema.photos.id, photoId));
  changed(photo.houseId);
}

export async function deletePhoto(photoId: string) {
  const db = await getDb();
  const photo = await db.query.photos.findFirst({ where: eq(schema.photos.id, photoId) });
  if (!photo) return;
  await deleteVersionAssets([photoId]);
  await deleteAsset(photo.publicId);
  await db.delete(schema.photos).where(eq(schema.photos.id, photoId));
  changed(photo.houseId);
}

/* ---------- Clean up ---------- */

/** Finds the photo and the version an edit starts from (null = the original). */
async function loadSource(photoId: string, fromVersionId: string | null) {
  const db = await getDb();
  const photo = await db.query.photos.findFirst({ where: eq(schema.photos.id, photoId) });
  if (!photo) return null;
  const pick = (a: { publicId: string; secureUrl: string; assetId: string; width: number; height: number }) => ({
    publicId: a.publicId,
    secureUrl: a.secureUrl,
    assetId: a.assetId,
    width: a.width,
    height: a.height,
  });
  if (!fromVersionId) return { photo, version: null, ...pick(photo) };
  const version = await db.query.photoVersions.findFirst({
    where: and(eq(schema.photoVersions.id, fromVersionId), eq(schema.photoVersions.photoId, photoId)),
  });
  if (!version) return null;
  return { photo, version, ...pick(version) };
}

export type CleanUpResult = { versionId?: string; error?: string };

/** Removes the named items from a photo (or one of its versions) and saves the result. */
export async function cleanUpPhoto(
  photoId: string,
  rawItems: string[],
  fromVersionId: string | null,
): Promise<CleanUpResult> {
  const items = cleanItemNames(rawItems);
  if (items.length === 0) return { error: "Add at least one thing to remove." };
  const source = await loadSource(photoId, fromVersionId);
  if (!source) return { error: "That photo no longer exists." };

  let result;
  try {
    result = await removeObjects({
      sourcePublicId: source.publicId,
      items,
      houseId: source.photo.houseId,
      photoId,
    });
  } catch (e) {
    console.warn("[stagely] clean up failed", e);
    return { error: e instanceof Error ? e.message : "The clean up failed. Try again." };
  }

  const db = await getDb();
  const versionId = randomUUID();
  await db.insert(schema.photoVersions).values({
    id: versionId,
    photoId,
    parentVersionId: source.version?.id ?? null,
    kind: "cleanup",
    items,
    ...result,
    createdAt: new Date(),
  });
  // The newest clean up is what the gallery shows; the user can switch back.
  await db.update(schema.photos).set({ activeVersionId: versionId }).where(eq(schema.photos.id, photoId));
  changed(source.photo.houseId, photoId);
  return { versionId };
}

export type StageResult = { versionId?: string; error?: string; quota?: GenerationQuota | null };

/** Furnishes an interior photo (or one of its versions) in the chosen style. */
export async function stagePhoto(
  photoId: string,
  input: { style: string; room: string; notes?: string },
  fromVersionId: string | null,
): Promise<StageResult> {
  const style = styleById(input.style);
  if (!style) return { error: "Choose a style." };
  const room = STAGING_ROOMS.includes(input.room) ? input.room : null;
  if (!room) return { error: "Choose which room this is." };
  const notes = (input.notes ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_STAGING_NOTES) || null;

  const source = await loadSource(photoId, fromVersionId);
  if (!source) return { error: "That photo no longer exists." };
  if (source.photo.space === "exterior") {
    return { error: "Staging is for interior photos. Use Day to night for exterior photos." };
  }

  const versionId = randomUUID();
  let result;
  try {
    result = await stageRoom({
      source,
      prompt: stagingPrompt({ room, style, notes }),
      houseId: source.photo.houseId,
      photoId,
      versionId,
    });
  } catch (e) {
    console.warn("[stagely] staging failed", e);
    return { error: e instanceof Error ? e.message : "Staging failed. Try again." };
  }

  const db = await getDb();
  await db.insert(schema.photoVersions).values({
    id: versionId,
    photoId,
    parentVersionId: source.version?.id ?? null,
    kind: "staging",
    items: [],
    style: style.id,
    notes,
    issues: result.issues,
    ...result.asset,
    createdAt: new Date(),
  });
  // A photo that may have changed the house stays out of the gallery until someone has looked at it.
  if (result.issues.length === 0) {
    await db.update(schema.photos).set({ activeVersionId: versionId }).where(eq(schema.photos.id, photoId));
  }
  // Remember the room if the photo didn't have one yet.
  if (!source.photo.room) {
    await db.update(schema.photos).set({ room }).where(eq(schema.photos.id, photoId));
  }
  changed(source.photo.houseId, photoId);
  return { versionId, quota: result.quota };
}

/* ---------- Day to night ---------- */

/** The version to relight. One that's already relit goes back to the daytime photo it came from. */
async function loadDaytime(photoId: string, fromVersionId: string | null) {
  let source = await loadSource(photoId, fromVersionId);
  while (source?.version?.kind === "time") source = await loadSource(photoId, source.version.parentVersionId);
  return source;
}

export type DaylightSetup =
  | { error: string }
  | { error?: undefined; image: string; sky: string | null; scene: Scene };

/** Finds the sky, windows and outdoor lights, so the browser can preview any time of day. */
export async function prepareDaylight(photoId: string, fromVersionId: string | null): Promise<DaylightSetup> {
  const source = await loadDaytime(photoId, fromVersionId);
  if (!source) return { error: "That photo no longer exists." };
  if (source.photo.space !== "exterior") return { error: "Day to night is for exterior photos." };
  try {
    const [sky, scene] = await Promise.all([skyMaskUrl(source), source.photo.scene ?? findLights(source.photo)]);
    if (!source.photo.scene) {
      const db = await getDb();
      await db.update(schema.photos).set({ scene }).where(eq(schema.photos.id, photoId));
    }
    return { image: photoUrl(source, { width: 1280 }), sky, scene };
  } catch (e) {
    console.warn("[stagely] day to night setup failed", e);
    return { error: e instanceof Error ? e.message : "Couldn't set up this photo. Try again." };
  }
}

/** Relights the full-size photo with the chosen settings and saves it as a new version. */
export async function saveDaylight(
  photoId: string,
  input: { time: number; lights: number },
  fromVersionId: string | null,
): Promise<{ versionId?: string; error?: string }> {
  const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(Number(n) || 0)));
  const time = clamp(input.time);
  const lights = clamp(input.lights);
  if (time === 0) return { error: "Move the slider away from day first." };
  const source = await loadDaytime(photoId, fromVersionId);
  if (!source) return { error: "That photo no longer exists." };
  if (source.photo.space !== "exterior") return { error: "Day to night is for exterior photos." };
  const scene = source.photo.scene;
  if (!scene) return { error: "Set up this photo first." };

  let saved;
  try {
    const [photo, skyUrl] = await Promise.all([fetchForRelight(source), skyMaskUrl(source)]);
    const { data, info } = await sharp(photo).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let sky: Buffer | null = null;
    if (skyUrl) {
      const res = await fetch(skyUrl);
      if (!res.ok) throw new Error("Couldn't load the sky outline from Cloudinary. Try again.");
      sky = await sharp(Buffer.from(await res.arrayBuffer()))
        .resize(info.width, info.height, { fit: "fill" })
        .extractChannel(0)
        .raw()
        .toBuffer();
    }
    const out = Buffer.alloc(data.length);
    relight(prepare(data, info.width, info.height, sky, scene), time, lights, out);
    const jpeg = await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } })
      .removeAlpha()
      .jpeg({ quality: 90 })
      .toBuffer();
    saved = await uploadEdit(jpeg, { houseId: source.photo.houseId, photoId, tag: "time" });
  } catch (e) {
    console.warn("[stagely] day to night failed", e);
    return { error: e instanceof Error ? e.message : "Couldn't save that version. Try again." };
  }

  const db = await getDb();
  const versionId = randomUUID();
  await db.insert(schema.photoVersions).values({
    id: versionId,
    photoId,
    parentVersionId: source.version?.id ?? null,
    kind: "time",
    items: [],
    style: timeNear(time).id,
    ...saved,
    createdAt: new Date(),
  });
  await db.update(schema.photos).set({ activeVersionId: versionId }).where(eq(schema.photos.id, photoId));
  changed(source.photo.houseId, photoId);
  return { versionId };
}

/** Asks Claude what could be removed from the photo (or one of its versions). */
export async function suggestItems(photoId: string, fromVersionId: string | null) {
  const source = await loadSource(photoId, fromVersionId);
  if (!source) return { items: [] as string[], error: "That photo no longer exists." };
  try {
    return { items: await suggestClutter(source, source.photo.space) };
  } catch (e) {
    console.warn("[stagely] suggestions failed", e);
    return { items: [] as string[], error: e instanceof Error ? e.message : "Couldn't look at the photo." };
  }
}

/** Chooses which version the gallery shows and staging starts from. Null = the original. */
export async function setActiveVersion(photoId: string, versionId: string | null) {
  const db = await getDb();
  const photo = await db.query.photos.findFirst({ where: eq(schema.photos.id, photoId) });
  if (!photo) return;
  if (versionId) {
    const v = await db.query.photoVersions.findFirst({
      where: and(eq(schema.photoVersions.id, versionId), eq(schema.photoVersions.photoId, photoId)),
    });
    if (!v) return;
  }
  await db.update(schema.photos).set({ activeVersionId: versionId }).where(eq(schema.photos.id, photoId));
  changed(photo.houseId, photoId);
}

export async function deleteVersion(versionId: string) {
  const db = await getDb();
  const version = await db.query.photoVersions.findFirst({ where: eq(schema.photoVersions.id, versionId) });
  if (!version) return;
  const photo = await db.query.photos.findFirst({ where: eq(schema.photos.id, version.photoId) });
  await deleteAsset(version.publicId);
  await db.delete(schema.photoVersions).where(eq(schema.photoVersions.id, versionId));
  if (photo?.activeVersionId === versionId) {
    await db.update(schema.photos).set({ activeVersionId: null }).where(eq(schema.photos.id, photo.id));
  }
  if (photo) changed(photo.houseId, photo.id);
}

/* ---------- Listing videos ---------- */

export async function getVideoSignature(houseId: string) {
  const db = await getDb();
  const house = await db.query.houses.findFirst({ where: eq(schema.houses.id, houseId) });
  if (!house) throw new Error("That house no longer exists.");
  return signUpload(houseId, "video");
}

/** Saves a video the browser just made and uploaded. */
export async function saveVideo(
  houseId: string,
  input: {
    public_id: string;
    secure_url: string;
    format: string;
    duration: number;
    bytes: number;
    title: string;
    rooms: number;
  },
): Promise<{ id?: string; error?: string }> {
  const ours =
    input.public_id.startsWith(videoFolder(houseId) + "/") &&
    input.secure_url.startsWith("https://res.cloudinary.com/");
  if (!ours) return { error: "That video doesn't belong to this house." };
  const db = await getDb();
  const house = await db.query.houses.findFirst({ where: eq(schema.houses.id, houseId) });
  if (!house) return { error: "That house no longer exists." };
  const id = randomUUID();
  await db.insert(schema.videos).values({
    id,
    houseId,
    title: input.title.trim().slice(0, 100) || house.address,
    rooms: Math.max(0, Math.round(Number(input.rooms) || 0)),
    publicId: input.public_id,
    secureUrl: input.secure_url,
    format: input.format,
    duration: Number(input.duration) || 0,
    bytes: Number(input.bytes) || null,
    createdAt: new Date(),
  });
  revalidatePath(`/houses/${houseId}/video`);
  return { id };
}

export async function deleteVideo(videoId: string) {
  const db = await getDb();
  const video = await db.query.videos.findFirst({ where: eq(schema.videos.id, videoId) });
  if (!video) return;
  await deleteAsset(video.publicId, "video");
  await db.delete(schema.videos).where(eq(schema.videos.id, videoId));
  revalidatePath(`/houses/${video.houseId}/video`);
}
