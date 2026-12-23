import { afterEach, expect, test } from "bun:test";
import { replace, restoreBrowser } from "./captureTestHelpers";
import { loadServerVoiceCatalog } from "./catalog";

afterEach(restoreBrowser);
test("reads server speech and matcher availability", async () => {
  const catalog = {
    providers: [{ id: "openai" as const, label: "OpenAI", available: true }],
    matchers: [{ id: "luna", label: "Luna", available: false }],
  };
  replace(globalThis, "fetch", async () => Response.json(catalog));
  expect(await loadServerVoiceCatalog()).toEqual(catalog);
});
test("invalid or unavailable catalogs leave browser options usable", async () => {
  for (const response of [
    new Response("", { status: 503 }),
    new Response("bad json"),
    Response.json({ providers: {}, matchers: [] }),
    Response.json({ providers: [], matchers: [{ available: "false" }] }),
  ]) {
    replace(globalThis, "fetch", async () => response);
    expect(await loadServerVoiceCatalog()).toEqual({
      providers: [],
      matchers: [],
    });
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
    expect(await loadServerVoiceCatalog()).toEqual({
      providers: [],
      matchers: [],
    });
  }
  const signal = AbortSignal.abort();
  await expect(loadServerVoiceCatalog(signal)).rejects.toBe(signal.reason);
});
