import "server-only";
import { sql } from "drizzle-orm";
import type { AppDb } from "@/db";
import { voiceMinutes, voiceUsage } from "@/db/schema";

/** Paid calls per user and UTC day. A fully remote event uses two. */
export const DAILY_VOICE_REQUESTS = 1_500;

/** Counts one paid call atomically. Returns false once the day is used up. */
export async function consumeVoiceQuota(
  db: AppDb,
  userId: string,
  { limit = DAILY_VOICE_REQUESTS, nowMs = Date.now() } = {},
): Promise<boolean> {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const { day: usedDay, requests } = voiceUsage;
  const counted = await db
    .insert(voiceUsage)
    .values({ userId, day, requests: 1 })
    .onConflictDoUpdate({
      target: voiceUsage.userId,
      set: {
        day,
        requests: sql`CASE WHEN ${usedDay} = ${day} THEN ${requests} + 1 ELSE 1 END`,
      },
      setWhere: sql`${usedDay} != ${day} OR ${requests} < ${limit}`,
    })
    .returning({ requests });
  return counted.length > 0;
}

export async function consumeVoiceMinute(
  db: AppDb,
  userId: string,
  { limit = 60, nowMs = Date.now() } = {},
): Promise<boolean> {
  const minute = new Date(nowMs).toISOString().slice(0, 16);
  const { minute: usedMinute, requests } = voiceMinutes;
  const counted = await db
    .insert(voiceMinutes)
    .values({ userId, minute, requests: 1 })
    .onConflictDoUpdate({
      target: voiceMinutes.userId,
      set: {
        minute,
        requests: sql`CASE WHEN ${usedMinute} = ${minute} THEN ${requests} + 1 ELSE 1 END`,
      },
      setWhere: sql`${usedMinute} != ${minute} OR ${requests} < ${limit}`,
    })
    .returning({ requests });
  return counted.length > 0;
}
