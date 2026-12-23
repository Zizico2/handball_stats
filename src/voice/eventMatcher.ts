import {
  type TranscriptMatch,
  transcriptMatchSchema,
  type VoiceMatchContext,
  voiceMatchContextSchema,
} from "./buildVoiceDraft";
import {
  DEFAULT_MATCHER_ID,
  RULES_MATCHER_ID,
  VOICE_TIMEOUT_MS,
} from "./constants";
import { matchTranscript } from "./rules/matchTranscript";
import { readVoiceResponse, type VoiceFetch, voiceSignal } from "./transport";

export async function matchVoiceEvent(
  matcher: string,
  transcript: string,
  context: VoiceMatchContext,
  signal?: AbortSignal,
  fetchImpl: VoiceFetch = fetch,
): Promise<TranscriptMatch> {
  signal?.throwIfAborted();
  const parsed = voiceMatchContextSchema.safeParse(context);
  if (!parsed.success)
    return { ok: false, reason: parsed.error.issues[0].message };
  if (matcher === RULES_MATCHER_ID)
    return matchTranscript(transcript, parsed.data);
  const response = await fetchImpl("/api/voice/match", {
    method: "POST",
    signal: voiceSignal(signal, VOICE_TIMEOUT_MS + 5000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ matcher, transcript, context: parsed.data }),
  });
  return readVoiceResponse(response, transcriptMatchSchema, "Match failed");
}

export function preferredMatcher(
  stored: string | null,
  matchers: ReadonlyArray<{ id: string; available: boolean }>,
) {
  if (stored === RULES_MATCHER_ID) return stored;
  const preferred = stored ?? DEFAULT_MATCHER_ID;
  return matchers.some((item) => item.id === preferred && item.available)
    ? preferred
    : RULES_MATCHER_ID;
}
