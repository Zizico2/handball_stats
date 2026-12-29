"use client";
import { Button, Typography } from "@heroui/react";
import { Mic, Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RULES_MATCHER_ID, VOICE_MAX_CAPTURE_MS } from "@/voice/constants";
import { VoiceReviewDialog } from "./dialogs/VoiceReviewDialog";
import type { useVoiceInput } from "./hooks/useVoiceInput";

type Controls = ReturnType<typeof useVoiceInput>;
type Preferences = Controls["preferences"];
type Capture = Pick<
  Controls["voice"],
  "state" | "enabled" | "begin" | "finish" | "cancel" | "busy"
>;
export function VoiceInput({
  voice,
  preferences,
  review,
  disabled,
  getPlayerLabel,
}: Controls & { getPlayerLabel: (number: number) => string }) {
  const remoteMatcher = preferences.serverMatchers.find(
    (item) => item.id === preferences.matcherId,
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <VoiceRecordButton voice={voice} />
        <VoiceOptions
          preferences={preferences}
          disabled={disabled || voice.busy}
        />
      </div>
      <p className="text-sm text-muted">{preferences.provider.description}</p>
      {remoteMatcher && (
        <p className="text-sm text-muted">
          {remoteMatcher.label} sends the transcript, roster, lineup and active
          suspension participants to OpenAI.
        </p>
      )}
      <div role="status" className="text-sm text-muted">
        {voice.state.phase === "idle" &&
          (voice.state.error ?? availability(preferences))}
        {voice.state.phase === "preparing" && "Waiting for microphone…"}
        {voice.state.phase === "finalizing" && "Finishing recording…"}
        {voice.state.phase === "listening" && "Listening…"}
        {voice.state.phase === "transcribing" && "Transcribing…"}
      </div>
      {review && (
        <VoiceReviewDialog review={review} getPlayerLabel={getPlayerLabel} />
      )}
    </div>
  );
}

function availability({
  loading,
  providerId,
  provider,
  matcherId,
  openAiConfigured,
}: Preferences) {
  if (!matcherId || (loading && providerId === "openai"))
    return "Loading voice options…";
  if (!provider.isAvailable())
    return providerId === "local"
      ? "This browser has no speech recognition."
      : "This browser cannot record audio.";
  if (providerId === "openai" && !openAiConfigured)
    return "OpenAI is unavailable. Switch to browser speech.";
  return "Hold to talk, or tap twice to start and stop. Stops at 5 seconds.";
}

function VoiceOptions({
  preferences,
  disabled,
}: {
  preferences: Preferences;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const {
    provider,
    providerId,
    openAiConfigured,
    matcherId,
    serverMatchers,
    chooseMatcher,
    chooseProvider,
  } = preferences;
  const label =
    matcherId === RULES_MATCHER_ID
      ? "Rules"
      : serverMatchers.find((m) => m.id === matcherId)?.label;
  return (
    <>
      <Button
        aria-label="Voice settings"
        aria-expanded={open}
        variant="secondary"
        isDisabled={disabled}
        onPress={() => setOpen(!open)}
      >
        <Settings className="size-4" />
        {provider.label} · {label ?? "…"}
      </Button>
      {open && (
        <div className="flex basis-full flex-col gap-2">
          <Typography.Paragraph>Speech</Typography.Paragraph>
          <div className="grid grid-cols-2 gap-2">
            <Button
              isDisabled={disabled || !openAiConfigured}
              aria-pressed={providerId === "openai"}
              variant={providerId === "openai" ? "primary" : "secondary"}
              onPress={() => chooseProvider("openai")}
            >
              OpenAI
            </Button>
            <Button
              isDisabled={disabled}
              aria-pressed={providerId === "local"}
              variant={providerId === "local" ? "primary" : "secondary"}
              onPress={() => chooseProvider("local")}
            >
              Browser speech
            </Button>
          </div>
          <Typography.Paragraph>Matcher</Typography.Paragraph>
          <div className="grid grid-cols-2 gap-2">
            <Button
              isDisabled={disabled}
              aria-pressed={matcherId === RULES_MATCHER_ID}
              variant={matcherId === RULES_MATCHER_ID ? "primary" : "secondary"}
              onPress={() => chooseMatcher(RULES_MATCHER_ID)}
            >
              Rules
            </Button>
            {serverMatchers.map((item) => (
              <Button
                key={item.id}
                isDisabled={disabled || !item.available}
                aria-pressed={matcherId === item.id}
                variant={matcherId === item.id ? "primary" : "secondary"}
                onPress={() => chooseMatcher(item.id)}
              >
                {item.label}
              </Button>
            ))}
          </div>
          {!preferences.loading && !openAiConfigured && (
            <p>OpenAI is unavailable on this server.</p>
          )}
        </div>
      )}
    </>
  );
}

const HOLD_MS = 250;

function VoiceRecordButton({ voice }: { voice: Capture }) {
  const { state, enabled, begin, finish, cancel } = voice;
  const pointer = useRef<number | null>(null);
  const [holding, setHolding] = useState(false);
  const [seconds, setSeconds] = useState(VOICE_MAX_CAPTURE_MS / 1000);
  const pressedAt = useRef(0);
  const preparing = state.phase === "preparing";
  const listening = state.phase === "listening";
  useEffect(() => {
    if (state.phase !== "listening") {
      if (!preparing) pointer.current = null;
      setHolding(false);
      return;
    }
    const update = () => {
      const elapsed = Date.now() - state.startedAt;
      setSeconds(
        Math.max(0, Math.ceil((VOICE_MAX_CAPTURE_MS - elapsed) / 1000)),
      );
      setHolding(
        pointer.current !== null && Date.now() - pressedAt.current >= HOLD_MS,
      );
    };
    update();
    const timer = setInterval(update, 100);
    return () => clearInterval(timer);
  }, [state, preparing]);
  function toggle() {
    if (listening || preparing) finish();
    else if (state.phase === "idle" && enabled) void begin();
  }
  return (
    <>
      <Button
        // Scrolling would cancel the pointer and discard a held recording.
        className="min-h-11 grow touch-none"
        aria-pressed={listening}
        isDisabled={!preparing && !listening && (!enabled || voice.busy)}
        variant={listening ? "danger" : "primary"}
        onPress={(event) => {
          if (
            event.pointerType === "keyboard" ||
            event.pointerType === "virtual"
          )
            toggle();
        }}
        onPointerDown={(event) => {
          if (
            !event.isPrimary ||
            event.button !== 0 ||
            pointer.current !== null
          )
            return;
          if (state.phase === "idle" && enabled) {
            const { currentTarget: button, pointerId } = event;
            pressedAt.current = Date.now();
            pointer.current = pointerId;
            // React Aria releases capture during pointerdown. Reclaim it after
            // the press handlers so releasing outside still ends a long hold.
            queueMicrotask(() => {
              if (pointer.current === pointerId && button.isConnected)
                button.setPointerCapture(pointerId);
            });
          }
          toggle();
        }}
        onPointerUp={(event) => {
          if (pointer.current !== event.pointerId) return;
          pointer.current = null;
          if (
            (listening || preparing) &&
            Date.now() - pressedAt.current >= HOLD_MS
          )
            finish();
        }}
        onPointerCancel={(event) => {
          if (pointer.current === event.pointerId) cancel();
        }}
      >
        <Mic className="size-4" />
        {preparing
          ? "Cancel microphone"
          : listening
            ? holding
              ? "Release to finish"
              : "Stop recording"
            : "Voice event"}
        {listening && (
          <span aria-hidden="true" data-testid="voice-countdown">
            {seconds}s
          </span>
        )}
      </Button>
      {(listening ||
        preparing ||
        state.phase === "finalizing" ||
        state.phase === "transcribing") && (
        <Button variant="secondary" onPress={cancel}>
          Cancel
        </Button>
      )}
    </>
  );
}
