import { env } from "cloudflare:test";
import { expect, test } from "vitest";

test("the Worker rate limiter isolates voice calls by user", async () => {
  const key = crypto.randomUUID();
  const limit = env.VOICE_LIMIT;
  expect((await limit.limit({ key })).success).toBe(true);
  expect((await limit.limit({ key })).success).toBe(true);
  expect((await limit.limit({ key })).success).toBe(false);
  expect((await limit.limit({ key: crypto.randomUUID() })).success).toBe(true);
});
