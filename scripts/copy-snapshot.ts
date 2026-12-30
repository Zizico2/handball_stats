import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { type Client, createClient, type InStatement } from "@libsql/client";

const tables = [
  "teams",
  "team_players",
  "quick_sub_pairs",
  "games",
  "active_game",
  "pause_toggles",
  "player_events",
  "voice_usage",
];
// Added after the D1 schema was frozen. The copy leaves them at their defaults.
const newColumns: Record<string, string[]> = {
  games: [
    "clock_phase",
    "clock_accumulated_ms",
    "clock_running_since_ms",
    "clock_version",
  ],
};
const [file, mode] = process.argv.slice(2);
const url = process.env.TURSO_DATABASE_URL;
if (!file || !existsSync(file) || !url || !["copy", "verify"].includes(mode))
  throw Error(
    "Supply an offline SQLite snapshot and copy or verify, and set TURSO_DATABASE_URL",
  );
const source = createClient({
  url: pathToFileURL(resolve(file)).href,
  intMode: "bigint",
});
const target = createClient({
  url,
  authToken: process.env.TURSO_AUTH_TOKEN || undefined,
  intMode: "bigint",
});
async function check(client: Client) {
  if ((await client.execute("PRAGMA foreign_key_check")).rows.length)
    throw Error("Foreign key violations");
  if ((await client.execute("PRAGMA integrity_check")).rows[0][0] !== "ok")
    throw Error("Integrity check failed");
}
async function sequence(db: Client, table: string) {
  return (
    await db.execute({
      sql: "SELECT seq FROM sqlite_sequence WHERE name=?",
      args: [table],
    })
  ).rows[0]?.seq;
}
async function count(db: Client, table: string) {
  return (await db.execute(`SELECT COUNT(*) FROM ${table}`)).rows[0][0];
}
try {
  await check(source);
  await check(target);
  if ((await target.execute("PRAGMA foreign_keys")).rows[0][0] !== BigInt(1))
    throw Error("Foreign keys disabled");
  const writes: InStatement[] = [];
  for (const table of tables) {
    const rows = await source.execute(`SELECT * FROM ${table} ORDER BY id`);
    const columns = (
      await target.execute(`SELECT * FROM ${table} LIMIT 0`)
    ).columns.filter(
      (col) => rows.columns.includes(col) || !newColumns[table]?.includes(col),
    );
    if (
      rows.columns.length !== columns.length ||
      !columns.every((col) => rows.columns.includes(col))
    )
      throw Error(`Schema mismatch: ${table}`);
    if (mode !== "copy") continue;
    if (
      (await count(target, table)) !== BigInt(0) ||
      ((await sequence(target, table)) ?? BigInt(0)) !== BigInt(0)
    )
      throw Error(`Expected unused destination: ${table}`);
    const sql =
      "INSERT INTO " +
      table +
      " (" +
      columns.map((c) => `"${c}"`).join(",") +
      ") VALUES (" +
      columns.map(() => "?").join(",") +
      ")";
    for (const row of rows.rows)
      writes.push({ sql, args: columns.map((c) => row[c]) });
    const seq = await sequence(source, table);
    writes.push({
      sql: "DELETE FROM sqlite_sequence WHERE name=?",
      args: [table],
    });
    if (seq != null) {
      writes.push({
        sql: "INSERT INTO sqlite_sequence (name,seq) VALUES (?,?)",
        args: [table, seq],
      });
    }
  }
  // One write batch, so a failed insert cannot leave a partial cutover.
  if (writes.length) await target.batch(writes, "write");
  await check(target);
  for (const table of tables) {
    const expected = await count(source, table);
    if (
      expected !== (await count(target, table)) ||
      (await sequence(source, table)) !== (await sequence(target, table))
    )
      throw Error(`Count or sequence mismatch: ${table}`);
    console.log(table, String(expected), "verified");
  }
} finally {
  source.close();
  target.close();
}
