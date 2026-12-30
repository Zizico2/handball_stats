import { beforeEach, expect, test } from "vitest";
import { consumeVoiceMinute } from "@/server/voice/voiceQuota";
import { getTestDb, resetAppTables } from "./db";

beforeEach(resetAppTables);
test("the minute voice quota is per user and resets on the next minute", async () => {
  const db = getTestDb();
  const nowMs = Date.UTC(2026, 11, 29, 23, 59);
  const consume = (userId: string, time = nowMs) =>
    consumeVoiceMinute(db, userId, { limit: 2, nowMs: time });
  expect(await consume("a")).toBe(true);
  expect(await consume("a")).toBe(true);
  expect(await consume("a")).toBe(false);
  expect(await consume("b")).toBe(true);
  const nextMinute = nowMs + 60_000;
  expect(await consume("a", nextMinute)).toBe(true);
  expect(await consume("a", nextMinute)).toBe(true);
  expect(await consume("a", nextMinute)).toBe(false);
});
test("concurrent requests cannot exceed the minute voice quota", async () => {
  const db = getTestDb();
  const results = await Promise.all(
    Array.from({ length: 6 }, () => consumeVoiceMinute(db, "a", { limit: 3 })),
  );
  expect(results.filter(Boolean)).toHaveLength(3);
});
test("the 61st simultaneous request is rejected", async () => {
  const results = await Promise.all(
    Array.from({ length: 61 }, () =>
      consumeVoiceMinute(getTestDb(), "paid", { nowMs: 0 }),
    ),
  );
  expect(results.filter(Boolean)).toHaveLength(60);
});
