import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { connection } from "next/server";
import { getDb, schema } from "@/db";
import type { House, Photo, PhotoVersion } from "@/db/schema";

export type HouseSummary = House & {
  photoCount: number;
  interiorCount: number;
  exteriorCount: number;
  unsortedCount: number;
  cover: PhotoWithActive | null;
};

/** A photo plus the edited version the gallery should show (null = the original). */
export type PhotoWithActive = Photo & { active: PhotoVersion | null };

async function withActive(photos: Photo[]): Promise<PhotoWithActive[]> {
  const ids = photos.map((p) => p.activeVersionId).filter((v): v is string => Boolean(v));
  if (ids.length === 0) return photos.map((p) => ({ ...p, active: null }));
  const db = await getDb();
  const versions = await db.select().from(schema.photoVersions).where(inArray(schema.photoVersions.id, ids));
  return photos.map((p) => ({ ...p, active: versions.find((v) => v.id === p.activeVersionId) ?? null }));
}

/** Every house with its photo counts and a cover photo (first exterior, else first photo). */
export async function listHouses(): Promise<HouseSummary[]> {
  await connection();
  const db = await getDb();
  const houses = await db.select().from(schema.houses).orderBy(desc(schema.houses.createdAt));
  const photos = await withActive(
    await db.select().from(schema.photos).orderBy(asc(schema.photos.createdAt)),
  );
  return houses.map((h) => {
    const mine = photos.filter((p) => p.houseId === h.id);
    return {
      ...h,
      photoCount: mine.length,
      interiorCount: mine.filter((p) => p.space === "interior").length,
      exteriorCount: mine.filter((p) => p.space === "exterior").length,
      unsortedCount: mine.filter((p) => p.space === "unsorted").length,
      cover: mine.find((p) => p.space === "exterior") ?? mine[0] ?? null,
    };
  });
}

export async function getHouse(
  id: string,
): Promise<{ house: House; photos: PhotoWithActive[] } | null> {
  await connection();
  const db = await getDb();
  const house = await db.query.houses.findFirst({ where: eq(schema.houses.id, id) });
  if (!house) return null;
  const photos = await db
    .select()
    .from(schema.photos)
    .where(eq(schema.photos.houseId, id))
    .orderBy(asc(schema.photos.createdAt));
  return { house, photos: await withActive(photos) };
}

/** One photo with its house and every edited version, oldest first. */
export async function getPhotoDetail(houseId: string, photoId: string) {
  await connection();
  const db = await getDb();
  const house = await db.query.houses.findFirst({ where: eq(schema.houses.id, houseId) });
  const photo = await db.query.photos.findFirst({
    where: and(eq(schema.photos.id, photoId), eq(schema.photos.houseId, houseId)),
  });
  if (!house || !photo) return null;
  const versions = await db
    .select()
    .from(schema.photoVersions)
    .where(eq(schema.photoVersions.photoId, photoId))
    .orderBy(asc(schema.photoVersions.createdAt));
  return { house, photo, versions };
}
