import "dotenv/config";
import { migrate } from "drizzle-orm/libsql/migrator";
import { getDb } from "@/server/db";
import { sqliteErrorText } from "@/server/sqliteErrors";

const db = await getDb();
try {
  await migrate(db, { migrationsFolder: "drizzle" });
  const fk = await db.$client.execute("PRAGMA foreign_keys");
  if (
    Number(fk.rows[0][0]) !== 1 ||
    (await db.$client.execute("PRAGMA foreign_key_check")).rows.length
  )
    throw Error("Foreign key verification failed");
  // Verify the actual write connection rejects an orphan, including on Turso.
  const transaction = await db.$client.transaction("write");
  try {
    await transaction.execute(
      "INSERT INTO team_players (user_id,client_id,team_id,name,number) VALUES ('fk-probe','fk-probe',-1,'probe',1)",
    );
    throw Error("Database accepted an orphan player");
  } catch (error) {
    if (
      !/foreign key constraint failed|SQLITE_CONSTRAINT_FOREIGNKEY/i.test(
        sqliteErrorText(error),
      )
    )
      throw error;
  } finally {
    await transaction.rollback();
  }
} finally {
  db.$client.close();
}
