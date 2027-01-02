import { sql } from "drizzle-orm";
import { createDb } from "@/db";
import * as schema from "@/db/schema";

export function getTestDb() {
  return database;
}

/** Deletes app rows in FK-safe order. Preserves migration history. */
export async function resetAppTables() {
  const db = getTestDb();
  const allRows = sql`1 = 1`;
  await db.delete(schema.activeGame).where(allRows);
  await db.delete(schema.gameEvents).where(allRows);
  await db.delete(schema.gameLineups).where(allRows);
  await db.delete(schema.gamePlayers).where(allRows);
  await db.delete(schema.games).where(allRows);
  await db.delete(schema.quickSubPairs).where(allRows);
  await db.delete(schema.teamPlayers).where(allRows);
  await db.delete(schema.teams).where(allRows);
  await db.delete(schema.voiceUsage).where(allRows);
  await db.delete(schema.voiceMinutes).where(allRows);
}

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, expect } from "vitest";

const folder = mkdtempSync(join(tmpdir(), "arcazzi-"));
const client = createClient({ url: `file:${join(folder, "test.db")}` });
const database = createDb(client);
afterAll(() => {
  client.close();
  rmSync(folder, { recursive: true, force: true });
});
await migrate(database, { migrationsFolder: "drizzle" });
expect((await client.execute("PRAGMA foreign_keys")).rows[0][0]).toBe(1);
