import { afterEach, expect, test, vi } from "vitest";
import { browserSpeechProvider as provider } from "@/voice/browserSpeech";
import { replace, restoreBrowser } from "./captureTestHelpers";

afterEach(restoreBrowser);
const request = { keywords: [], maxDurationMs: 500, onTranscribing: () => {} };
function listen() {
  let recognition!: Recognition;
  class Recognition {
    lang = "";
    interimResults = true;
    onstart?: () => void;
    start() {
      recognition = this;
      this.onstart?.();
    }
    stop = vi.fn(() => {});
    abort = vi.fn(() => {});
    onresult?: (event: unknown) => void;
    onerror?: (event: { error: string }) => void;
    onend?: () => void;
    say(...pieces: [string, boolean][]) {
      this.onresult?.({
        results: pieces.map(([transcript, isFinal]) => ({
          0: { transcript },
          isFinal,
        })),
      });
    }
  }
  replace(globalThis, "window", { SpeechRecognition: Recognition });
  const onTranscribing = vi.fn(() => {});
  const session = provider.start({ ...request, onTranscribing });
  return { recognition, session, onTranscribing };
}
test("uses the browser locale and final segments of the latest result list", async () => {
  replace(navigator, "language", "pt-PT");
  const { recognition: r, session } = listen();
  expect(provider.isAvailable()).toBe(true);
  expect(r.lang).toBe("pt-PT");
  expect(r.interimResults).toBe(false);
  r.say(["sete", true], ["gol", false]);
  r.say(["sete ", true], [" golo", true]);
  r.onend?.();
  session.finish();
  expect(await session.result).toBe("sete golo");
  expect(r.stop).not.toHaveBeenCalled();
});
test("defaults to browser locale and ignores interim-only speech", async () => {
  const { recognition: r, session } = listen();
  expect(r.lang).toBe(navigator.language);
  r.say(["seven goal", false]);
  session.finish();
  r.onend?.();
  expect(await session.result).toBe("");
});
test("unavailable recognition and startup failures reject", async () => {
  replace(globalThis, "window", {});
  expect(provider.isAvailable()).toBe(false);
  await expect(provider.start(request).result).rejects.toThrow(
    "no speech recognition",
  );
  replace(globalThis, "window", {
    webkitSpeechRecognition: class {
      start() {
        throw new Error("busy");
      }
      abort() {}
    },
  });
  await expect(provider.start(request).result).rejects.toThrow("busy");
});
test("silence is distinct from microphone errors", async () => {
  const silent = listen();
  silent.recognition.onerror?.({ error: "no-speech" });
  expect(await silent.session.result).toBe("");
  const denied = listen();
  denied.recognition.onerror?.({ error: "not-allowed" });
  await expect(denied.session.result).rejects.toThrow("not-allowed");
});
test("cancel while finishing discards results and ignores late events", async () => {
  const { recognition: r, session, onTranscribing } = listen();
  r.say(["goal", true]);
  session.finish();
  session.finish();
  session.cancel();
  session.cancel();
  r.onend?.();
  expect(await session.result).toBe("");
  expect(r.stop).toHaveBeenCalledTimes(1);
  expect(r.abort).toHaveBeenCalledTimes(1);
  expect(onTranscribing).toHaveBeenCalledTimes(1);
});
test("automatically stops, then aborts if recognition never ends", async () => {
  vi.useFakeTimers();
  const { recognition: r, session } = listen();
  vi.advanceTimersByTime(500);
  expect(r.stop).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(5000);
  await expect(session.result).rejects.toThrow("Timed out");
  expect(r.abort).toHaveBeenCalledTimes(1);
});
