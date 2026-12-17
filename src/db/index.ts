import "server-only";
import { mkdirSync } from "node:fs";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

// Local SQLite file for the MVP. To move to Postgres later, switch this file to
// drizzle-orm/node-postgres and port schema.ts to pg-core (the columns map 1:1).
const url = process.env.DATABASE_URL ?? "file:./data/stagely.db";

const BOOTSTRAP = [
  `CREATE TABLE IF NOT EXISTS houses (
    id TEXT PRIMARY KEY,
    address TEXT NOT NULL,
    city TEXT,
    notes TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY,
    house_id TEXT NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
    public_id TEXT NOT NULL,
    asset_id TEXT NOT NULL,
    secure_url TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    format TEXT,
    bytes INTEGER,
    original_filename TEXT,
    space TEXT NOT NULL DEFAULT 'unsorted',
    room TEXT,
    space_source TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS photos_house_idx ON photos(house_id)`,
  `CREATE TABLE IF NOT EXISTS photo_versions (
    id TEXT PRIMARY KEY,
    photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
    parent_version_id TEXT,
    kind TEXT NOT NULL,
    items TEXT NOT NULL,
    public_id TEXT NOT NULL,
    asset_id TEXT NOT NULL,
    secure_url TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS photo_versions_photo_idx ON photo_versions(photo_id)`,
  `CREATE TABLE IF NOT EXISTS videos (
    id TEXT PRIMARY KEY,
    house_id TEXT NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    rooms INTEGER NOT NULL,
    public_id TEXT NOT NULL,
    secure_url TEXT NOT NULL,
    format TEXT NOT NULL,
    duration REAL NOT NULL,
    bytes INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS videos_house_idx ON videos(house_id)`,
];

// Columns added after a table first shipped. Each is added once if it's missing.
const ADDED_COLUMNS: { table: string; column: string; sql: string }[] = [
  { table: "photos", column: "active_version_id", sql: "ALTER TABLE photos ADD COLUMN active_version_id TEXT" },
  { table: "photos", column: "scene", sql: "ALTER TABLE photos ADD COLUMN scene TEXT" },
  { table: "photo_versions", column: "style", sql: "ALTER TABLE photo_versions ADD COLUMN style TEXT" },
  { table: "photo_versions", column: "notes", sql: "ALTER TABLE photo_versions ADD COLUMN notes TEXT" },
  { table: "photo_versions", column: "issues", sql: "ALTER TABLE photo_versions ADD COLUMN issues TEXT" },
];

type Db = ReturnType<typeof drizzle<typeof schema>>;

const globalForDb = globalThis as unknown as {
  stagelyClient?: Client;
  stagelyReady?: Promise<void>;
};

function getClient(): Client {
  if (!globalForDb.stagelyClient) {
    if (url.startsWith("file:./data/")) mkdirSync("./data", { recursive: true });
    globalForDb.stagelyClient = createClient({ url });
  }
  return globalForDb.stagelyClient;
}

const db: Db = drizzle(getClient(), { schema });

/** Creates the tables on first use. Await before any query. */
export async function getDb(): Promise<Db> {
  if (!globalForDb.stagelyReady) {
    const client = getClient();
    globalForDb.stagelyReady = (async () => {
      await client.execute("PRAGMA foreign_keys = ON");
      for (const sql of BOOTSTRAP) await client.execute(sql);
      for (const c of ADDED_COLUMNS) {
        const info = await client.execute(`PRAGMA table_info(${c.table})`);
        if (!info.rows.some((r) => r.name === c.column)) await client.execute(c.sql);
      }
    })();
  }
  await globalForDb.stagelyReady;
  return db;
}

export { schema };
