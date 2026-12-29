import { afterEach, expect, test, vi } from "vitest";
import { browserCanRecordAudio, startAudioCapture } from "@/voice/recordAudio";
import { microphone, replace, restoreBrowser } from "./captureTestHelpers";

afterEach(restoreBrowser);
test("release before permission stops late tracks without recording", async () => {
  const { stream, stop, recorder } = microphone();
  const pending = Promise.withResolvers<typeof stream>();
  replace(navigator, "mediaDevices", { getUserMedia: () => pending.promise });
  const session = startAudioCapture(500);
  session.finish();
  expect(await session.result).toBeNull();
  pending.resolve(stream);
  await pending.promise;
  expect(stop).toHaveBeenCalledTimes(1);
  expect(recorder.state).toBe("inactive");
});
test("permission denial rejects instead of reporting silence", async () => {
  replace(navigator, "mediaDevices", {
    getUserMedia: async () => {
      throw new DOMException("Denied", "NotAllowedError");
    },
  });
  await expect(startAudioCapture(500).result).rejects.toThrow(
    "Microphone permission denied",
  );
});
test("pending permission is bounded", async () => {
  replace(navigator, "mediaDevices", {
    getUserMedia: () => new Promise(() => {}),
  });
  vi.useFakeTimers();
  const session = startAudioCapture(500);
  vi.advanceTimersByTime(30000);
  await expect(session.result).rejects.toThrow(
    "Timed out waiting for the microphone",
  );
});
test("combines chunks including the final chunk and releases tracks once", async () => {
  const { recorder, stop } = microphone();
  expect(browserCanRecordAudio()).toBe(true);
  const session = startAudioCapture(500);
  await Promise.resolve();
  recorder.chunk("first");
  session.finish();
  session.finish();
  recorder.chunk("last");
  recorder.onstop?.();
  const blob = await session.result;
  expect(blob?.type).toBe("audio/webm");
  expect(await blob?.text()).toBe("firstlast");
  session.cancel();
  expect(recorder.stop).toHaveBeenCalledTimes(1);
  expect(stop).toHaveBeenCalledTimes(1);
});
test("constructor failure releases the microphone", async () => {
  const { stop } = microphone();
  replace(
    globalThis,
    "MediaRecorder",
    class {
      static isTypeSupported() {
        return true;
      }
      constructor() {
        throw new Error("failed");
      }
    },
  );
  await expect(startAudioCapture(500).result).rejects.toThrow(
    "Could not record",
  );
  expect(stop).toHaveBeenCalledTimes(1);
});
test("recorder errors reject and release the microphone", async () => {
  const { recorder, stop } = microphone();
  const session = startAudioCapture(500);
  await Promise.resolve();
  recorder.onerror?.();
  await expect(session.result).rejects.toThrow("Could not record");
  expect(stop).toHaveBeenCalledTimes(1);
});
for (const finishing of [true, false]) {
  test(`cancel while ${finishing ? "finishing" : "recording"} stops tracks immediately`, async () => {
    const { recorder, stop } = microphone();
    const session = startAudioCapture(500);
    await Promise.resolve();
    recorder.chunk("secret");
    if (finishing) session.finish();
    session.cancel();
    session.cancel();
    expect(await session.result).toBeNull();
    expect(stop).toHaveBeenCalledTimes(1);
    recorder.onstop?.();
    expect(stop).toHaveBeenCalledTimes(1);
  });
}
test("automatic stop handles an empty clip", async () => {
  vi.useFakeTimers();
  const { recorder } = microphone();
  const session = startAudioCapture(500);
  await Promise.resolve();
  vi.advanceTimersByTime(500);
  expect(recorder.stop).toHaveBeenCalledTimes(1);
  recorder.chunk("");
  recorder.onstop?.();
  expect(await session.result).toBeNull();
});
test("missing recorder stop event cannot hold the microphone open", async () => {
  vi.useFakeTimers();
  const { stop } = microphone();
  const session = startAudioCapture(500);
  await Promise.resolve();
  session.finish();
  vi.advanceTimersByTime(5000);
  await expect(session.result).rejects.toThrow("Timed out");
  expect(stop).toHaveBeenCalledTimes(1);
});
test("permission wait does not shorten capture", async () => {
  vi.useFakeTimers();
  const { stream, recorder } = microphone();
  const pending = Promise.withResolvers<typeof stream>();
  replace(navigator, "mediaDevices", { getUserMedia: () => pending.promise });
  let started = false;
  const session = startAudioCapture(5000, () => {
    started = true;
  });
  vi.advanceTimersByTime(8000);
  expect(started).toBe(false);
  pending.resolve(stream);
  await pending.promise;
  expect(started).toBe(true);
  vi.advanceTimersByTime(4999);
  expect(recorder.stop).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(recorder.stop).toHaveBeenCalledTimes(1);
  recorder.onstop?.();
  expect(await session.result).toBeNull();
});
