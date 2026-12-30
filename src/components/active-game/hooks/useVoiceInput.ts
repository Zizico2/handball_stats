import { useEffect, useEffectEvent, useState } from "react";
import type {
  ClientId,
  EventStamp,
  PlayerEventDraft,
  TeamPlayer,
} from "@/datamodel";
import {
  formatDisqualifiedPlayerMessage,
  getDisqualifiedDraftParticipant,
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
  activePlayerIds: ReadonlySet<ClientId>;
  activeSuspensions: ActiveSuspension[];
  disqualifiedPlayerIds: ReadonlySet<ClientId>;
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
  activePlayerIds,
  activeSuspensions,
  disqualifiedPlayerIds,
  stamp,
  disabled,
  onEndSuspension,
  onCommit,
}: Input) {
  const preferences = useVoicePreferences();
  const numberById = new Map(
    players.map((player) => [player.id, player.number]),
  );
  const idByNumber = new Map(
    players.map((player) => [player.number, player.id]),
  );
  const activePlayerNumbers = [...activePlayerIds].flatMap((id) => {
    const number = numberById.get(id);
    return number === undefined ? [] : [number];
  });
  const disqualifiedPlayerNumbers = new Set(
    [...disqualifiedPlayerIds].flatMap((id) => {
      const number = numberById.get(id);
      return number === undefined ? [] : [number];
    }),
  );
  const voiceSuspensions = activeSuspensions.flatMap((suspension) => {
    const offender = numberById.get(suspension.offenderId);
    const servedBy = numberById.get(suspension.servedById);
    if (offender === undefined || servedBy === undefined) {
      return [];
    }
    return [{ id: suspension.id, offender, servedBy }];
  });
  const context = {
    players: players.map(({ name, number }) => ({ name, number })),
    activePlayerNumbers,
    disqualifiedPlayerNumbers: [...disqualifiedPlayerNumbers],
    activeSuspensions: voiceSuspensions,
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
    ? getDisqualifiedDraftParticipant(match.draft, disqualifiedPlayerNumbers)
    : null;
  const disqualificationError =
    disqualifiedParticipant === null
      ? null
      : formatDisqualifiedPlayerMessage(disqualifiedParticipant);
  const participantNumber = match?.ok ? warningParticipant(match.draft) : null;
  const participantId =
    participantNumber === null
      ? null
      : (idByNumber.get(participantNumber) ?? null);
  const suspensions =
    participantId === null
      ? []
      : suspensionsForPlayer(activeSuspensions, participantId);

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
            participantId !== null &&
            suspensions.length
              ? {
                  participantId,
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
