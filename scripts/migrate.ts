import "dotenv/config";
import { migrate } from "drizzle-orm/libsql/migrator";
import { getDb } from "@/server/db";

const db = await getDb();
try {
  await migrate(db, { migrationsFolder: "drizzle" });
  const fk = await db.$client.execute("PRAGMA foreign_keys");
  if (
    Number(fk.rows[0][0]) !== 1 ||
    (await db.$client.execute("PRAGMA foreign_key_check")).rows.length
  )
    throw Error("Foreign key verification failed");
} finally {
  db.$client.close();
}
