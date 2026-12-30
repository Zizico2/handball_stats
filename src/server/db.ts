import "server-only";
import { createClient } from "@libsql/client";
import { type AppDb, createDb } from "@/db";

let shared: AppDb | undefined;
export async function getDb() {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) throw new Error("Missing TURSO_DATABASE_URL");
  shared ??= createDb(
    createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined }),
  );
  return shared;
}
