import "server-only";
import z from "zod";
import { VOICE_TIMEOUT_MS } from "@/voice/constants";
import {
  transcriptSchema,
  type VoiceFetch,
  voiceSignal,
} from "@/voice/transport";
import { sanitizeVoiceKeywords } from "@/voice/voiceKeywords";
import { readOpenAiResponse } from "./openAiResponse";

const transcriptionResultSchema = transcriptSchema.extend({
  languages: z.array(z.object({ code: z.string().min(1) })).optional(),
});

const OPENAI_TRANSCRIPTIONS_URL =
  "https://api.openai.com/v1/audio/transcriptions";

const DEFAULT_PROMPT =
  "Handball match log. Short commands with a jersey number or player name and one event.";

export interface OpenAiTranscribeInput {
  apiKey: string;
  audio: Blob;
  filename: string;
  keywords?: string[];
  prompt?: string;
  signal?: AbortSignal;
  fetchImpl?: VoiceFetch<FormData>;
}

export async function transcribeWithOpenAi({
  apiKey,
  audio,
  filename,
  keywords = [],
  prompt = DEFAULT_PROMPT,
  signal,
  fetchImpl = fetch,
}: OpenAiTranscribeInput) {
  const form = new FormData();
  form.set("model", "gpt-transcribe");
  form.set("file", audio, filename);
  form.set("prompt", prompt.slice(0, 400));
  for (const keyword of sanitizeVoiceKeywords(keywords)) {
    form.append("keywords[]", keyword);
  }

  const response = await fetchImpl(OPENAI_TRANSCRIPTIONS_URL, {
    method: "POST",
    signal: voiceSignal(signal, VOICE_TIMEOUT_MS),
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  const payload = await readOpenAiResponse(response);
  const parsed = transcriptionResultSchema.safeParse(payload);
  if (!parsed.success)
    throw new Error("OpenAI returned an unreadable transcript");
  return parsed.data;
}
