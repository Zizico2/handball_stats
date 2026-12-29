import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { ApiEnv } from "@/server/api/types";
import { isLlmMatcherId, llmMatchers } from "@/server/voice/llmMatchers";
import { matchWithOpenAiModel } from "@/server/voice/matchWithOpenAiModel";
import { OpenAiHttpError } from "@/server/voice/openAiResponse";
import { transcribeWithOpenAi } from "@/server/voice/openaiTranscribe";
import { readOpenAiKey } from "@/server/voice/readOpenAiKey";
import { consumeVoiceQuota } from "@/server/voice/voiceQuota";
import { audioFilenameForMime } from "@/voice/audioFilename";
import { voiceMatchContextSchema } from "@/voice/buildVoiceDraft";
import { voiceCatalogSchema } from "@/voice/catalog";
import type { VoiceFetch } from "@/voice/transport";

function logProviderFailure(stage: "match" | "transcribe", error: unknown) {
  if (error instanceof Error && error.name === "AbortError") return;
  // Never log provider messages, which may contain the submitted content.
  console.warn("Voice provider request failed", {
    stage,
    status: error instanceof OpenAiHttpError ? error.status : undefined,
    category:
      error instanceof OpenAiHttpError
        ? "upstream"
        : error instanceof Error && error.name === "TimeoutError"
          ? "timeout"
          : error instanceof TypeError
            ? "transport"
            : "invalid_response",
  });
}
// Five seconds of compressed speech stays well below this at browser bitrates.
const MAX_AUDIO_BYTES = 250_000;

const MAX_MULTIPART_OVERHEAD = 32_768;
const MAX_MATCH_BYTES = 32_768;

const matchRequestSchema = z.object({
  matcher: z.string().min(1).max(40),
  transcript: z.string().trim().min(1).max(500),
  context: voiceMatchContextSchema,
});

interface VoiceRouteDeps {
  readOpenAiKey?: () => Promise<string | undefined>;
  allowRequest?: (userId: string) => Promise<boolean>;
  consumeQuota?: (userId: string) => Promise<boolean>;
  transcriptionFetch?: VoiceFetch<FormData>;
  matchFetch?: VoiceFetch;
}

function parseKeywords(value: FormDataEntryValue | null): string[] {
  if (typeof value !== "string" || !value.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

async function allowVoiceRequest(userId: string) {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = await getCloudflareContext({ async: true });
  return (await env.VOICE_LIMIT.limit({ key: userId })).success;
}

async function consumeDailyQuota(userId: string) {
  const { getDb } = await import("@/server/db");
  return consumeVoiceQuota(await getDb(), userId);
}

const QUOTA_ERROR =
  "Daily voice limit reached. Use browser speech and Rules until tomorrow.";

export function createVoiceRoutes(deps: VoiceRouteDeps = {}) {
  const readKey = deps.readOpenAiKey ?? readOpenAiKey;
  const allowRequest = deps.allowRequest ?? allowVoiceRequest;
  const consumeQuota = deps.consumeQuota ?? consumeDailyQuota;

  return new Hono<ApiEnv>()
    .use(
      "/transcribe",
      bodyLimit({
        maxSize: MAX_AUDIO_BYTES + MAX_MULTIPART_OVERHEAD,
        onError: (c) => c.json({ error: "Audio clip is too large" }, 413),
      }),
    )
    .use(
      "/match",
      bodyLimit({
        maxSize: MAX_MATCH_BYTES,
        onError: (c) => c.json({ error: "Match request is too large" }, 413),
      }),
    )
    .use("*", async (c, next) => {
      if (c.req.method === "POST" && !(await allowRequest(c.env.userId))) {
        return c.json(
          { error: "Too many voice requests. Try again shortly." },
          429,
        );
      }
      return next();
    })
    .get("/providers", async (c) => {
      const available = Boolean(await readKey());
      return c.json(
        voiceCatalogSchema.parse({
          providers: [{ id: "openai", label: "OpenAI", available }],
          matchers: Object.entries(llmMatchers).map(([id, { label }]) => ({
            id,
            label,
            available,
          })),
        }),
      );
    })
    .post("/transcribe", async (c) => {
      const form = await c.req.formData().catch(() => null);
      if (!form) {
        return c.json({ error: "Expected a multipart audio upload" }, 400);
      }

      const provider = form.get("provider");
      if (provider !== "openai") {
        return c.json(
          { error: "This server only transcribes with the OpenAI provider" },
          400,
        );
      }

      const file = form.get("file");
      if (!(file instanceof File) || file.size === 0) {
        return c.json({ error: "Missing audio" }, 400);
      }
      if (file.size > MAX_AUDIO_BYTES) {
        return c.json({ error: "Audio clip is too large" }, 413);
      }

      const filename = audioFilenameForMime(file.type);
      if (!filename) return c.json({ error: "Unsupported audio format" }, 415);
      const apiKey = await readKey();
      if (!apiKey) {
        return c.json({ error: "OpenAI transcription is not configured" }, 503);
      }
      if (!(await consumeQuota(c.env.userId)))
        return c.json({ error: QUOTA_ERROR }, 429);

      try {
        const { text } = await transcribeWithOpenAi({
          signal: c.req.raw.signal,
          apiKey,
          audio: file,
          filename,
          keywords: parseKeywords(form.get("keywords")),
          fetchImpl: deps.transcriptionFetch,
        });
        return c.json({ provider: "openai" as const, text });
      } catch (error) {
        logProviderFailure("transcribe", error);
        if (error instanceof Error && error.name === "TimeoutError")
          return c.json({ error: "Transcription timed out" }, 504);
        return c.json({ error: "Transcription failed" }, 502);
      }
    })
    .post("/match", async (c) => {
      const body = await c.req.json().catch(() => null);
      const parsed = matchRequestSchema.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: "Invalid match request" }, 400);
      }

      const { transcript, context, matcher } = parsed.data;
      if (!isLlmMatcherId(matcher)) {
        return c.json({ error: "Unknown matcher" }, 400);
      }

      const apiKey = await readKey();
      if (!apiKey) {
        return c.json({ error: "This matcher is not configured" }, 503);
      }
      if (!(await consumeQuota(c.env.userId)))
        return c.json({ error: QUOTA_ERROR }, 429);

      try {
        const result = await matchWithOpenAiModel({
          matcher,
          signal: c.req.raw.signal,
          apiKey,
          transcript,
          context,
          fetchImpl: deps.matchFetch,
        });
        return c.json(result);
      } catch (error) {
        logProviderFailure("match", error);
        if (error instanceof Error && error.name === "TimeoutError")
          return c.json({ error: "Match timed out" }, 504);
        return c.json({ error: "Match failed" }, 502);
      }
    });
}

export const voiceRoutes = createVoiceRoutes();
