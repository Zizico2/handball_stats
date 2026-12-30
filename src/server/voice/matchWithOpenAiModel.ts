import "server-only";
import z from "zod";
import {
  type TranscriptMatch,
  type VoiceMatchContext,
  voiceDraftFromExtraction,
  voiceExtractionSchema,
} from "@/voice/buildVoiceDraft";
import { VOICE_TIMEOUT_MS } from "@/voice/constants";
import { type VoiceFetch, voiceSignal } from "@/voice/transport";
import { commandData, handballPrompt } from "./handballPrompt";
import { type LlmMatcherId, llmMatchers } from "./llmMatchers";
import { readOpenAiResponse } from "./openAiResponse";

const { $schema: _dialect, ...eventSchema } =
  voiceExtractionSchema.toJSONSchema();

const message = z.object({
  type: z.literal("message"),
  role: z.literal("assistant"),
  status: z.literal("completed"),
  content: z
    .array(
      z.discriminatedUnion("type", [
        z.object({
          type: z.literal("output_text"),
          text: z.string().trim().min(1),
        }),
        z.object({ type: z.literal("refusal"), refusal: z.string() }),
      ]),
    )
    .length(1),
});
const completedResponse = z.object({
  status: z.literal("completed"),
  output: z.array(
    z.discriminatedUnion("type", [
      message,
      z.object({ type: z.literal("reasoning") }),
    ]),
  ),
});

function readExtraction(payload: unknown): unknown {
  const parsed = completedResponse.safeParse(payload);
  if (!parsed.success)
    throw new Error("OpenAI returned an incomplete or invalid match");
  const messages = parsed.data.output.filter((item) => item.type === "message");
  if (messages.length !== 1) throw new Error("Expected one assistant message");
  const [part] = messages[0].content;
  if (part.type === "refusal")
    throw new Error("OpenAI declined to match that phrase");
  try {
    return JSON.parse(part.text);
  } catch {
    throw new Error("OpenAI returned an unreadable match");
  }
}

interface MatchInput {
  matcher: LlmMatcherId;
  apiKey: string;
  transcript: string;
  context: VoiceMatchContext;
  signal?: AbortSignal;
  fetchImpl?: VoiceFetch;
}

export async function matchWithOpenAiModel({
  matcher,
  apiKey,
  transcript,
  context,
  signal,
  fetchImpl = fetch,
}: MatchInput): Promise<TranscriptMatch> {
  if (!apiKey.trim()) throw new Error("OpenAI matcher is not configured");
  const response = await fetchImpl("https://api.openai.com/v1/responses", {
    method: "POST",
    signal: voiceSignal(signal, VOICE_TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: llmMatchers[matcher].model,
      store: false,
      max_output_tokens: 1024,
      input: [
        { role: "system", content: handballPrompt },
        { role: "user", content: commandData(transcript, context) },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "handball_event",
          strict: true,
          schema: eventSchema,
        },
      },
    }),
  });
  const payload = await readOpenAiResponse(response);
  return voiceDraftFromExtraction(readExtraction(payload), context);
}
