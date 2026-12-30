import { useEffect, useEffectEvent, useState } from "react";
import type { EventStamp, PlayerEventDraft, TeamPlayer } from "@/datamodel";
import {
  formatDisqualifiedPlayerMessage,
  getDisqualifiedParticipant,
} from "@/lib/disqualifiedPlayers";
import { validateDraftAgainstMatch } from "@/voice/buildVoiceDraft";
import { useVoiceCapture } from "@/voice/useVoiceCapture";
import { useVoicePreferences } from "@/voice/useVoicePreferences";
import {
  type ActiveSuspension,
  suspensionsForPlayer,
  warningParticipant,
} from "../utils/activeSuspensions";

interface Input {
  players: TeamPlayer[];
  activePlayerNumbers: ReadonlySet<number>;
  activeSuspensions: ActiveSuspension[];
  disqualifiedPlayerNumbers: ReadonlySet<number>;
  stamp: EventStamp | null;
  disabled: boolean;
  onEndSuspension: (
    suspension: ActiveSuspension,
    stamp: EventStamp,
  ) => Promise<boolean>;
  onCommit: (draft: PlayerEventDraft, stamp: EventStamp) => void;
}

export function useVoiceInput({
  players,
  activePlayerNumbers,
  activeSuspensions,
  disqualifiedPlayerNumbers,
  stamp,
  disabled,
  onEndSuspension,
  onCommit,
}: Input) {
  const preferences = useVoicePreferences();
  const context = {
    players: players.map(({ name, number }) => ({ name, number })),
    activePlayerNumbers: [...activePlayerNumbers],
    disqualifiedPlayerNumbers: [...disqualifiedPlayerNumbers],
    activeSuspensions,
  };
  const voice = useVoiceCapture({
    ...preferences,
    context,
    stamp,
    enabled: !disabled && preferences.providerReady,
  });
  const { state, cancel, retry } = voice;
  const [step, setStep] = useState<"review" | "warning" | "ending" | "ended">(
    "review",
  );
  const [error, setError] = useState<string>();
  const match = state.phase === "review" ? state.match : null;
  const disqualifiedParticipant = match?.ok
    ? getDisqualifiedParticipant(match.draft, disqualifiedPlayerNumbers)
    : null;
  const disqualificationError =
    disqualifiedParticipant === null
      ? null
      : formatDisqualifiedPlayerMessage(disqualifiedParticipant);
  const participant = match?.ok ? warningParticipant(match.draft) : null;
  const suspensions =
    participant === null
      ? []
      : suspensionsForPlayer(context.activeSuspensions, participant);

  function save(confirmed = false) {
    setStep("review");
    setError(undefined);
    if (state.phase !== "review" || !match?.ok || disabled) return;
    if (disqualificationError) {
      setError(disqualificationError);
      return;
    }
    const invalid = validateDraftAgainstMatch(match.draft, context);
    if (invalid) {
      setError(invalid.reason);
      return;
    }
    if (!confirmed && suspensions.length) {
      setStep("warning");
      return;
    }
    try {
      onCommit(match.draft, state.stamp);
      discard();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save event");
    }
  }

  async function end(suspension: ActiveSuspension) {
    if (state.phase !== "review" || disabled) return;
    setStep("ending");
    const ended = await onEndSuspension(suspension, state.stamp);
    setStep(ended ? "ended" : "review");
  }

  // Resume only from a mounted review, using the latest lineup and match guards.
  const resume = useEffectEvent(() => save());
  useEffect(() => {
    if (step === "ended") resume();
  }, [step]);

  function discard() {
    setStep("review");
    setError(undefined);
    cancel();
  }
  const review =
    state.phase === "matching" || state.phase === "review"
      ? {
          transcript: state.transcript,
          draft: match?.ok ? match.draft : null,
          players: context.players,
          notes: match?.ok ? match.notes : [],
          reason: match && !match.ok ? match.reason : null,
          warning:
            !disqualificationError &&
            step === "warning" &&
            participant !== null &&
            suspensions.length
              ? {
                  participant,
                  suspensions,
                  back: () => setStep("review"),
                  proceed: () => save(true),
                  end,
                }
              : null,
          waiting: step === "ending" || step === "ended",
          disabled,
          saveBlocked: disqualificationError !== null,
          error: error ?? disqualificationError ?? undefined,
          discard,
          save: () => save(),
          retry: () => {
            setError(undefined);
            retry();
          },
          canRetry: voice.enabled,
        }
      : null;
  return { preferences, disabled, review, voice, busy: voice.busy };
}
export type VoiceReview = NonNullable<
  ReturnType<typeof useVoiceInput>["review"]
>;
