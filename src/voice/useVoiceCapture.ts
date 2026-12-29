import { useEffect, useState } from "react";
import type { EventStamp } from "@/datamodel";
import type { TranscriptMatch, VoiceMatchContext } from "./buildVoiceDraft";
import { RULES_MATCHER_ID, VOICE_MAX_CAPTURE_MS } from "./constants";
import { matchVoiceEvent } from "./eventMatcher";
import type { SpeechCaptureSession, SpeechProvider } from "./speechProvider";
import { voiceKeywords } from "./voiceKeywords";

export type VoiceState =
  | { phase: "idle"; error?: string }
  | { phase: "preparing" }
  | { phase: "finalizing" }
  | { phase: "listening"; startedAt: number }
  | { phase: "transcribing" }
  | { phase: "matching"; transcript: string }
  | {
      phase: "review";
      transcript: string;
      match: TranscriptMatch;
      stamp: EventStamp;
    };

interface Options {
  provider: SpeechProvider;
  matcherId: string | null;
  enabled: boolean;
  context: VoiceMatchContext;
  stamp: EventStamp | null;
}

// A failed remote match must not lose the spoken event or its match time.
async function matchWithFallback(
  matcherId: string,
  transcript: string,
  context: VoiceMatchContext,
  signal: AbortSignal,
): Promise<TranscriptMatch> {
  try {
    return await matchVoiceEvent(matcherId, transcript, context, signal);
  } catch (error) {
    if (signal.aborted || matcherId === RULES_MATCHER_ID) throw error;
    const match = await matchVoiceEvent(
      RULES_MATCHER_ID,
      transcript,
      context,
      signal,
    );
    const failure = "Online matching failed.";
    return match.ok
      ? { ...match, notes: [`${failure} Matched with Rules.`, ...match.notes] }
      : { ...match, reason: `${failure} ${match.reason}` };
  }
}

// Own one in-flight microphone session and its downstream request together.
export function createVoiceCapture(update: (state: VoiceState) => void) {
  let current: AbortController | null = null;
  let session: SpeechCaptureSession | null = null;
  function dispose() {
    current?.abort();
    current = null;
    session?.cancel();
    session = null;
  }
  function cancel() {
    dispose();
    update({ phase: "idle" });
  }
  async function begin({
    provider,
    matcherId,
    enabled,
    context,
    stamp,
  }: Options) {
    if (!enabled || !stamp || !matcherId || current) return;
    const controller = new AbortController();
    const { signal } = controller;
    current = controller;
    update({ phase: "preparing" });
    try {
      session = provider.start({
        keywords: voiceKeywords(context.players),
        maxDurationMs: VOICE_MAX_CAPTURE_MS,
        onListening: () => {
          if (!signal.aborted)
            update({ phase: "listening", startedAt: Date.now() });
        },
        onFinalizing: () => {
          if (!signal.aborted) update({ phase: "finalizing" });
        },
        onTranscribing: () => {
          if (!signal.aborted) update({ phase: "transcribing" });
        },
      });
      const transcript = (await session.result).trim();
      if (signal.aborted) return;
      session = null;
      update({ phase: "matching", transcript });
      const match: TranscriptMatch = transcript
        ? await matchWithFallback(matcherId, transcript, context, signal)
        : { ok: false, reason: "No speech heard" };
      if (!signal.aborted)
        update({ phase: "review", transcript, match, stamp });
    } catch (error) {
      if (signal.aborted) return;
      dispose();
      update({
        phase: "idle",
        error: error instanceof Error ? error.message : "Voice input failed",
      });
    }
  }
  function finish() {
    session?.finish();
  }
  return { begin, finish, cancel, dispose };
}

export function useVoiceCapture(options: Options) {
  const [state, setState] = useState<VoiceState>({ phase: "idle" });
  const [capture] = useState(() => createVoiceCapture(setState));
  useEffect(() => capture.dispose, [capture]);
  return {
    state,
    enabled: options.enabled,
    busy: state.phase !== "idle",
    begin: () => capture.begin(options),
    finish: () => {
      if (state.phase === "preparing") capture.cancel();
      else if (state.phase === "listening") capture.finish();
    },
    cancel: capture.cancel,
    // Repeating a rejected phrase still describes the original moment.
    retry: () => {
      const stamp = state.phase === "review" ? state.stamp : options.stamp;
      capture.cancel();
      void capture.begin({ ...options, stamp });
    },
  };
}
