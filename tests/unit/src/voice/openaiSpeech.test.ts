import { afterEach, expect, test, vi } from "vitest";
import { openAiSpeechProvider as provider } from "@/voice/openaiSpeech";
import { microphone, replace, restoreBrowser } from "./captureTestHelpers";

afterEach(restoreBrowser);
async function start(
  upload: (
    url: string,
    init: { body: FormData; signal: AbortSignal },
  ) => Promise<Response>,
) {
  const { recorder } = microphone();
  const onTranscribing = vi.fn(() => {});
  replace(globalThis, "fetch", upload);
  const session = provider.start({
    keywords: ["Alex"],
    maxDurationMs: 500,
    onTranscribing,
  });
  await Promise.resolve();
  function finish(text = "voice") {
    session.finish();
    recorder.chunk(text);
    recorder.onstop?.();
  }
  return { session, onTranscribing, finish, recorder };
}
test("uploads the clip with keywords and signals transcription once", async () => {
  const { session, onTranscribing, finish } = await start(
    async (url, { body }) => {
      expect(url).toBe("/api/voice/transcribe");
      expect(body.get("provider")).toBe("openai");
      expect(body.get("keywords")).toBe('["Alex"]');
      const file = body.get("file");
      if (!(file instanceof File)) throw new Error("Missing file");
      expect(file.name).toBe("utterance.webm");
      expect(await file.text()).toBe("voice");
      return Response.json({ text: " seven goal " });
    },
  );
  finish();
  expect(await session.result).toBe("seven goal");
  expect(onTranscribing).toHaveBeenCalledTimes(1);
});
for (const cancel of [true, false]) {
  test(`skips upload of ${cancel ? "cancelled" : "empty"} audio`, async () => {
    const upload = vi.fn(async () => Response.json({ text: "unexpected" }));
    const { session, onTranscribing, finish } = await start(upload);
    if (cancel) session.cancel();
    finish(cancel ? "secret" : "");
    expect(await session.result).toBe("");
    expect(onTranscribing).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });
}
test("aborting an in-flight upload resolves as cancellation", async () => {
  const started = Promise.withResolvers<AbortSignal>();
  const { session, finish } = await start(async (_url, { signal }) => {
    started.resolve(signal);
    return new Promise((_resolve, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason)),
    );
  });
  finish();
  const signal = await started.promise;
  session.cancel();
  expect(signal.aborted).toBe(true);
  expect(await session.result).toBe("");
});
test("unsupported formats are never labelled WebM", async () => {
  const upload = vi.fn(async () => Response.json({}));
  const { recorder, session, finish } = await start(upload);
  recorder.mimeType = "audio/unknown";
  finish();
  await expect(session.result).rejects.toThrow("Unsupported audio format");
  expect(upload).not.toHaveBeenCalled();
});
for (const [name, upload, message] of [
  [
    "network failure",
    async () => {
      throw new Error("offline");
    },
    "offline",
  ],
  [
    "invalid transcript",
    async () => Response.json({ text: 3 }),
    "Transcription failed",
  ],
  [
    "server error",
    async () => Response.json({ error: "Too large" }, { status: 413 }),
    "Too large",
  ],
  [
    "timeout",
    async () => {
      throw new DOMException("Timeout", "TimeoutError");
    },
    "Timeout",
  ],
] as const) {
  test(`propagates ${name}`, async () => {
    const { session, finish } = await start(upload);
    finish();
    await expect(session.result).rejects.toThrow(message);
  });
}
for (const name of ["TimeoutError", "AbortError"]) {
  test(`preserves ${name} while reading the transcript`, async () => {
    const error = new DOMException("interrupted", name);
    const { session, finish } = await start(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(error);
            },
          }),
        ),
    );
    finish();
    await expect(session.result).rejects.toBe(error);
  });
}
