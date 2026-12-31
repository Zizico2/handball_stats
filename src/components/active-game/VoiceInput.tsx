"use client";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Stack } from "@astryxdesign/core/Stack";
import * as stylex from "@stylexjs/stylex";
import { Mic, Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Action as Button, Picker } from "@/components/ui/Court";
import type { ClientId } from "@/datamodel";
import { RULES_MATCHER_ID, VOICE_MAX_CAPTURE_MS } from "@/voice/constants";
import { VoiceReviewDialog } from "./dialogs/VoiceReviewDialog";
import type { useVoiceInput } from "./hooks/useVoiceInput";

const styles = stylex.create({
  microphone: {
    touchAction: "none",
    minHeight: 44,
  },
});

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
}: Controls & { getPlayerLabel: (playerId: ClientId) => string }) {
  const providerLabel =
    preferences.providerId === "openai"
      ? "OpenAI"
      : "your browser’s speech service";
  const statusText =
    voice.state.phase === "idle"
      ? (voice.state.error ?? availability(preferences))
      : voice.state.phase === "preparing"
        ? `Waiting for microphone… · Audio → ${providerLabel}`
        : voice.state.phase === "finalizing"
          ? "Finishing recording…"
          : voice.state.phase === "listening"
            ? `Listening… · Audio → ${providerLabel}`
            : "Transcribing…";

  return (
    <Stack gap={1.5}>
      <Stack direction="horizontal" gap={2} align="center">
        <VoiceRecordButton voice={voice} />
        <VoiceOptions
          preferences={preferences}
          disabled={disabled || voice.busy}
        />
      </Stack>
      {statusText ? (
        <Stack gap={1} role="status">
          <small>{statusText}</small>
        </Stack>
      ) : null}
      {review && (
        <VoiceReviewDialog review={review} getPlayerLabel={getPlayerLabel} />
      )}
    </Stack>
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
  return null;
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
      <IconButton
        label="Voice settings"
        tooltip="Voice settings"
        aria-expanded={open}
        isDisabled={disabled}
        icon={<Settings size={20} aria-hidden />}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <Picker title="Voice settings" isOpen onClose={() => setOpen(false)}>
          <p>{provider.description}</p>
          {matcherId !== RULES_MATCHER_ID && (
            <p>
              {label} sends the transcript, roster, lineup and active suspension
              participants to OpenAI.
            </p>
          )}
          <p>Speech</p>
          <Stack gap={2}>
            <Button
              isDisabled={disabled || !openAiConfigured}
              aria-pressed={providerId === "openai"}
              variant={providerId === "openai" ? "primary" : "secondary"}
              onClick={() => chooseProvider("openai")}
            >
              OpenAI
            </Button>
            <Button
              isDisabled={disabled}
              aria-pressed={providerId === "local"}
              variant={providerId === "local" ? "primary" : "secondary"}
              onClick={() => chooseProvider("local")}
            >
              Browser speech
            </Button>
          </Stack>
          <p>Matcher</p>
          <Stack gap={2}>
            <Button
              isDisabled={disabled}
              aria-pressed={matcherId === RULES_MATCHER_ID}
              variant={matcherId === RULES_MATCHER_ID ? "primary" : "secondary"}
              onClick={() => chooseMatcher(RULES_MATCHER_ID)}
            >
              Rules
            </Button>
            {serverMatchers.map((item) => (
              <Button
                key={item.id}
                isDisabled={disabled || !item.available}
                aria-pressed={matcherId === item.id}
                variant={matcherId === item.id ? "primary" : "secondary"}
                onClick={() => chooseMatcher(item.id)}
              >
                {item.label}
              </Button>
            ))}
          </Stack>
          {!preferences.loading && !openAiConfigured && (
            <p>OpenAI is unavailable on this server.</p>
          )}
        </Picker>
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
        aria-pressed={listening}
        xstyle={styles.microphone}
        size="sm"
        width="100%"
        icon={<Mic size={18} />}
        isDisabled={!preparing && !listening && (!enabled || voice.busy)}
        variant={listening ? "destructive" : "secondary"}
        onClick={(event) => {
          if (event.detail === 0) toggle();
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
        <Button variant="secondary" onClick={cancel}>
          Cancel
        </Button>
      )}
    </>
  );
}
