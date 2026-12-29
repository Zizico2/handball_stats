import { beforeEach, expect, test } from "vitest";
import { consumeVoiceQuota } from "@/server/voice/voiceQuota";
import { getTestDb, resetAppTables } from "./db";

beforeEach(resetAppTables);
test("the daily voice quota is per user and resets on the next UTC day", async () => {
  const db = getTestDb();
  const nowMs = Date.UTC(2026, 11, 29, 23, 59);
  const consume = (userId: string, time = nowMs) =>
    consumeVoiceQuota(db, userId, { limit: 2, nowMs: time });
  expect(await consume("a")).toBe(true);
  expect(await consume("a")).toBe(true);
  expect(await consume("a")).toBe(false);
  expect(await consume("b")).toBe(true);
  const tomorrow = nowMs + 60_000;
  expect(await consume("a", tomorrow)).toBe(true);
  expect(await consume("a", tomorrow)).toBe(true);
  expect(await consume("a", tomorrow)).toBe(false);
});
test("concurrent requests cannot exceed the daily voice quota", async () => {
  const db = getTestDb();
  const results = await Promise.all(
    Array.from({ length: 6 }, () => consumeVoiceQuota(db, "a", { limit: 3 })),
  );
  expect(results.filter(Boolean)).toHaveLength(3);
});
