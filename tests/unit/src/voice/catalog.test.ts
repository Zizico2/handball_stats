import { afterEach, expect, test } from "vitest";
import {
  discoverVoiceCatalog,
  loadServerVoiceCatalog,
  type VoiceCatalog,
} from "@/voice/catalog";
import { replace, restoreBrowser } from "./captureTestHelpers";

afterEach(restoreBrowser);
const catalog: VoiceCatalog = {
  providers: [{ id: "openai", label: "OpenAI", available: true }],
  matchers: [{ id: "luna", label: "Luna", available: false }],
};
const empty: VoiceCatalog = { providers: [], matchers: [] };
test("reads server speech and matcher availability", async () => {
  replace(globalThis, "fetch", async () => Response.json(catalog));
  expect(await loadServerVoiceCatalog()).toEqual(catalog);
});
test("invalid or unavailable catalogs are reported as failures", async () => {
  for (const response of [
    new Response("", { status: 503 }),
    new Response("bad json"),
    Response.json({ providers: {}, matchers: [] }),
    Response.json({ providers: [], matchers: [{ available: "false" }] }),
  ]) {
    replace(globalThis, "fetch", async () => response);
    expect(await loadServerVoiceCatalog()).toBeNull();
  }
});
test("discovery tolerates offline and timeout failures but preserves caller cancellation", async () => {
  for (const error of [
    new TypeError("offline"),
    new DOMException("timeout", "TimeoutError"),
  ]) {
    replace(globalThis, "fetch", async () => {
      throw error;
    });
    expect(await loadServerVoiceCatalog()).toBeNull();
  }
  const signal = AbortSignal.abort();
  await expect(loadServerVoiceCatalog(signal)).rejects.toBe(signal.reason);
});
test("discovery offers browser options first and backs off until it succeeds", async () => {
  let attempts = 0;
  replace(globalThis, "fetch", async () => {
    attempts++;
    if (attempts < 3) throw new TypeError("offline");
    return Response.json(catalog);
  });
  const updates: VoiceCatalog[] = [];
  const delays: number[] = [];
  await discoverVoiceCatalog(
    (value) => updates.push(value),
    new AbortController().signal,
    async (delay) => {
      delays.push(delay);
    },
  );
  expect(updates).toEqual([empty, empty, catalog]);
  expect(delays).toEqual([5_000, 10_000]);
});
test("cancelling discovery ends the wait without another request", async () => {
  const controller = new AbortController();
  let attempts = 0;
  replace(globalThis, "fetch", async () => {
    attempts++;
    return new Response("", { status: 503 });
  });
  await discoverVoiceCatalog(
    () => queueMicrotask(() => controller.abort()),
    controller.signal,
  );
  expect(attempts).toBe(1);
});
