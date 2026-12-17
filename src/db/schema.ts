import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import type { Scene } from "@/lib/daylight";

export const houses = sqliteTable("houses", {
  id: text("id").primaryKey(),
  address: text("address").notNull(),
  city: text("city"),
  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export type Space = "interior" | "exterior" | "unsorted";

export const photos = sqliteTable("photos", {
  id: text("id").primaryKey(),
  houseId: text("house_id")
    .notNull()
    .references(() => houses.id, { onDelete: "cascade" }),
  // Cloudinary identifiers
  publicId: text("public_id").notNull(),
  assetId: text("asset_id").notNull(),
  secureUrl: text("secure_url").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  format: text("format"),
  bytes: integer("bytes"),
  originalFilename: text("original_filename"),
  // Sorting
  space: text("space").$type<Space>().notNull().default("unsorted"),
  room: text("room"),
  // Where the space value came from: "ai" (suggested) or "user" (set by hand)
  spaceSource: text("space_source").$type<"ai" | "user">(),
  // The edited version shown in the gallery and used for staging. Null = the original.
  activeVersionId: text("active_version_id"),
  // Exterior photos: where the windows and outdoor lights are, for day to night. Null = not looked at yet.
  scene: text("scene", { mode: "json" }).$type<Scene>(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export type VersionKind = "cleanup" | "staging" | "time";

/**
 * An edited copy of a photo: clutter removed, virtually staged, or relit for dusk. Each one is its own Cloudinary
 * asset, so the next edit or the staging step can start from it.
 */
export const photoVersions = sqliteTable("photo_versions", {
  id: text("id").primaryKey(),
  photoId: text("photo_id")
    .notNull()
    .references(() => photos.id, { onDelete: "cascade" }),
  // The version this edit was made from. Null = made from the original.
  parentVersionId: text("parent_version_id"),
  kind: text("kind").$type<VersionKind>().notNull(),
  // Clean up: what was removed, as a JSON array of strings. Otherwise [].
  items: text("items", { mode: "json" }).$type<string[]>().notNull(),
  // Staging: the furniture style id and any extra instructions. Day to night: the time id.
  style: text("style"),
  notes: text("notes"),
  // Staging: changes to the house itself that the check found. [] = passed. Null = made before the check existed.
  issues: text("issues", { mode: "json" }).$type<string[]>(),
  publicId: text("public_id").notNull(),
  assetId: text("asset_id").notNull(),
  secureUrl: text("secure_url").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

/** A finished vertical listing video, stored in Cloudinary. */
export const videos = sqliteTable("videos", {
  id: text("id").primaryKey(),
  houseId: text("house_id")
    .notNull()
    .references(() => houses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  // How many staged rooms it shows.
  rooms: integer("rooms").notNull(),
  publicId: text("public_id").notNull(),
  secureUrl: text("secure_url").notNull(),
  format: text("format").notNull(),
  duration: real("duration").notNull(),
  bytes: integer("bytes"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export type House = typeof houses.$inferSelect;
export type Photo = typeof photos.$inferSelect;
export type PhotoVersion = typeof photoVersions.$inferSelect;
export type Video = typeof videos.$inferSelect;
