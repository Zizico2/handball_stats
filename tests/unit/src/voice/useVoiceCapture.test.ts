import { afterEach, expect, test, vi } from "vitest";
import { testClientId } from "@/testing/clientId";
import { browserSpeechProvider } from "@/voice/browserSpeech";
import { createVoiceCapture, type VoiceState } from "@/voice/useVoiceCapture";
import { replace, restoreBrowser } from "./captureTestHelpers";

afterEach(restoreBrowser);
function setup() {
  const result = Promise.withResolvers<string>();
  const session = {
    result: result.promise,
    cancel: vi.fn(() => {}),
    finish: vi.fn(() => {}),
  };
  const start = vi.fn(
    ({
      onListening,
    }: import("@/voice/speechProvider").SpeechCaptureRequest) => {
      onListening?.();
      return session;
    },
  );
  const options = {
    provider: { ...browserSpeechProvider, start },
    enabled: true,
    matcherId: "rules",
    context: { players: [{ name: "Alex", number: 7 }] },
    stamp: {
      game_id: testClientId(1),
      half: "firstHalf" as const,
      ellapsed_seconds: 41,
    },
  };
  const states: VoiceState[] = [];
  const capture = createVoiceCapture((state) => states.push(state));
  return { result, session, start, options, states, capture };
}
test("disabled capture and incomplete game metadata never open the microphone", async () => {
  const { capture, options, start } = setup();
  await capture.begin({ ...options, enabled: false });
  await capture.begin({ ...options, stamp: null });
  await capture.begin({ ...options, matcherId: null });
  expect(start).not.toHaveBeenCalled();
});
test("duplicate starts share one attempt and review retains the capture time", async () => {
  const { capture, options, session, start, result, states } = setup();
  const pending = capture.begin(options);
  await capture.begin(options);
  expect(start).toHaveBeenCalledTimes(1);
  capture.finish();
  expect(session.finish).toHaveBeenCalledTimes(1);
  options.stamp = { ...options.stamp, ellapsed_seconds: 53 };
  result.resolve(" 7 goal from 9m ");
  await pending;
  expect(states.at(-1)).toMatchObject({
    phase: "review",
    stamp: { ellapsed_seconds: 41 },
    transcript: "7 goal from 9m",
    match: { ok: true },
  });
});
test("a cancelled transcript cannot replace a later review", async () => {
  const { capture, options, result, states, session } = setup();
  const pending = capture.begin(options);
  capture.cancel();
  expect(session.cancel).toHaveBeenCalledTimes(1);
  const next = setup();
  next.result.resolve("");
  await capture.begin(next.options);
  result.resolve("7 goal");
  await pending;
  expect(states.at(-1)).toMatchObject({
    phase: "review",
    match: { ok: false, reason: "No speech heard" },
  });
});
test("unmount cancels the microphone without publishing more state", async () => {
  const { capture, options, result, states, session } = setup();
  const pending = capture.begin(options);
  capture.dispose();
  result.resolve("7 goal");
  await pending;
  expect(session.cancel).toHaveBeenCalledTimes(1);
  expect(states.map((s) => s.phase)).toEqual(["preparing", "listening"]);
});
test("discard aborts matching and ignores a late response", async () => {
  const { capture, options, result, states } = setup();
  const started = Promise.withResolvers<AbortSignal>();
  const response = Promise.withResolvers<Response>();
  replace(
    globalThis,
    "fetch",
    (_url: string, init: { signal: AbortSignal }) => {
      started.resolve(init.signal);
      return response.promise;
    },
  );
  const pending = capture.begin({ ...options, matcherId: "luna" });
  result.resolve("7 goal");
  const signal = await started.promise;
  capture.cancel();
  expect(signal.aborted).toBe(true);
  response.resolve(Response.json({ ok: false, reason: "unclear" }));
  await pending;
  expect(states.at(-1)).toEqual({ phase: "idle" });
});
test("a failed remote match falls back to Rules with the original time", async () => {
  for (const [transcript, match] of [
    [
      "7 goal from 9m",
      {
        ok: true,
        draft: { player: 7, event: { goal: true, position: "9m+" } },
        notes: ["Online matching failed. Matched with Rules."],
      },
    ],
    [
      "7 goal",
      {
        ok: false,
        reason: "Online matching failed. Where was the shot taken from?",
      },
    ],
    [
      "7",
      {
        ok: false,
        reason: "Online matching failed. No matching event in that phrase",
      },
    ],
  ] as const) {
    const { capture, options, states, result } = setup();
    replace(globalThis, "fetch", async () =>
      Response.json({ error: "Match failed" }, { status: 502 }),
    );
    result.resolve(transcript);
    await capture.begin({ ...options, matcherId: "luna" });
    expect(states.at(-1)).toMatchObject({
      phase: "review",
      transcript,
      stamp: { ellapsed_seconds: 41 },
      match,
    });
  }
});
test("provider startup errors and matcher timeouts leave capture reusable", async () => {
  const { capture, options, states, result } = setup();
  await capture.begin({
    ...options,
    provider: {
      ...options.provider,
      start() {
        throw new Error("Permission denied");
      },
    },
  });
  expect(states.at(-1)).toEqual({ phase: "idle", error: "Permission denied" });
  replace(globalThis, "fetch", async () => {
    throw new DOMException("Timeout", "TimeoutError");
  });
  result.resolve("7 goal from 9m");
  await capture.begin({ ...options, matcherId: "luna" });
  expect(states.at(-1)).toMatchObject({ phase: "review", match: { ok: true } });
  capture.cancel();
  await capture.begin(options);
  expect(states.at(-1)?.phase).toBe("review");
});
