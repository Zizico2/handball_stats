import { describe, expect, test } from "bun:test";
import { transcribeWithOpenAi } from "@/server/voice/openaiTranscribe";
import { audioFilenameForMime } from "@/voice/audioFilename";
import type { VoiceFetch } from "@/voice/transport";
import { sanitizeVoiceKeywords } from "@/voice/voiceKeywords";

describe("transcribeWithOpenAi", () => {
  test("posts gpt-transcribe with keywords and returns text", async () => {
    const seen = { url: "", model: "", keywords: [] as string[] };
    const fetchImpl: VoiceFetch<FormData> = async (input, init) => {
      const form = init.body;
      expect(init.headers.Authorization).toBe("Bearer test-key");
      expect(form.has("language")).toBe(false);
      expect(form.has("languages")).toBe(false);
      expect(form.has("languages[]")).toBe(false);
      expect(form.get("prompt")).toContain("Handball match log");
      const file = form.get("file");
      if (!(file instanceof File)) throw new Error("Missing audio");
      expect(file.name).toBe("utterance.webm");
      expect(await file.text()).toBe("audio");
      seen.url = String(input);
      seen.model = String(form.get("model"));
      seen.keywords = form.getAll("keywords[]").map(String);
      return new Response(JSON.stringify({ text: " seven goal " }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const text = await transcribeWithOpenAi({
      apiKey: "test-key",
      audio: new Blob(["audio"], { type: "audio/webm" }),
      filename: "utterance.webm",
      keywords: ["Ana", "goal\n", "<bad>"],
      fetchImpl,
    });

    expect(text).toEqual({ text: "seven goal" });
    expect(seen.url).toContain("/v1/audio/transcriptions");
    expect(seen.model).toBe("gpt-transcribe");
    expect(seen.keywords).toContain("Ana");
    expect(seen.keywords).toContain("bad");
    expect(seen.keywords.some((keyword) => keyword.includes("\n"))).toBe(false);
  });

  const input = {
    apiKey: "test",
    audio: new Blob(["voice"]),
    filename: "clip.webm",
  };
  test("bounds prompts", async () => {
    await transcribeWithOpenAi({
      ...input,
      prompt: "x".repeat(500),
      fetchImpl: async (_url, { body }) => {
        expect(body.get("prompt")).toBe("x".repeat(400));
        return Response.json({ text: "sete" });
      },
    });
  });
  test("rejects unreadable transcripts", async () => {
    await expect(
      transcribeWithOpenAi({
        ...input,
        fetchImpl: async () => Response.json({ text: 42 }),
      }),
    ).rejects.toThrow("unreadable transcript");
  });
  test("preserves timeouts for the API route", async () => {
    const error = new DOMException("Timed out", "TimeoutError");
    await expect(
      transcribeWithOpenAi({
        ...input,
        fetchImpl: async () => {
          throw error;
        },
      }),
    ).rejects.toMatchObject({ name: "TimeoutError" });
  });

  test("rejects an error response", async () => {
    const fetchImpl: VoiceFetch<FormData> = async () =>
      new Response(JSON.stringify({ error: { message: "nope" } }), {
        status: 401,
      });
    await expect(
      transcribeWithOpenAi({
        apiKey: "test-key",
        audio: new Blob(["audio"]),
        filename: "utterance.webm",
        fetchImpl,
      }),
    ).rejects.toThrow("nope");
  });
});

describe("voice helpers", () => {
  test("picks a filename the transcription API accepts", () => {
    expect(audioFilenameForMime("audio/webm;codecs=opus")).toBe(
      "utterance.webm",
    );
    expect(audioFilenameForMime("audio/mp4")).toBe("utterance.m4a");
    expect(audioFilenameForMime("video/webm")).toBe("utterance.webm");
  });

  test("deduplicates before limiting keywords to 40", () => {
    const words = Array.from({ length: 42 }, (_, i) => String(i));
    expect(sanitizeVoiceKeywords([" 0 ", ...words])).toEqual(
      words.slice(0, 40),
    );
  });
  test("normalizes exact MIME types and rejects unknown formats", () => {
    expect(audioFilenameForMime(" Audio/OGG; codecs=opus")).toBe(
      "utterance.ogg",
    );
    expect(audioFilenameForMime("audio/fakewebm")).toBeNull();
  });
  test("drops empty and oversized keywords", () => {
    expect(sanitizeVoiceKeywords(["", "  goal  ", "x".repeat(90)])).toEqual([
      "goal",
    ]);
  });
});
test("keeps detected languages without exposing provider-specific fields", async () => {
  const transcribe = (languages: unknown) =>
    transcribeWithOpenAi({
      apiKey: "test",
      audio: new Blob(["voice"]),
      filename: "clip.wav",
      fetchImpl: async () =>
        Response.json({ text: " sete ", languages, other: true }),
    });
  expect(
    await transcribe([{ code: "pt", confidence: 0.9 }, { code: "en" }]),
  ).toEqual({ text: "sete", languages: [{ code: "pt" }, { code: "en" }] });
  await expect(transcribe([{ code: 1 }])).rejects.toThrow(
    "unreadable transcript",
  );
});
