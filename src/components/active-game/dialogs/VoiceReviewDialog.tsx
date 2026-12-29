import { MatchSyncFailureCallout } from "@/components/MatchSyncFailureCallout";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";
import type { VoiceReview } from "../hooks/useVoiceInput";
import { SuspensionWarningDialog } from "./SuspensionWarningDialog";

export function VoiceReviewDialog({
  review,
  getPlayerLabel,
}: {
  review: VoiceReview;
  getPlayerLabel: (number: number) => string;
}) {
  const {
    warning,
    disabled,
    waiting,
    transcript,
    error,
    summary,
    notes,
    reason,
    save,
    discard,
    retry,
    canRetry,
  } = review;
  if (warning)
    return (
      <SuspensionWarningDialog
        open
        getPlayerLabel={getPlayerLabel}
        playerLabel={getPlayerLabel(warning.participant)}
        isBlocked={disabled}
        suspensions={warning.suspensions}
        onCancel={warning.back}
        onContinue={warning.proceed}
        onEndAndContinue={warning.end}
      />
    );
  return (
    <FullscreenModal
      isOpen
      title="Voice event"
      onClose={() => {
        if (!waiting) discard();
      }}
    >
      <p>Heard: {transcript || "nothing"}</p>
      <MatchSyncFailureCallout />
      {error && <p role="alert">{error}</p>}
      {summary ? (
        <>
          <p>{summary}</p>
          {notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
          <Button
            isDisabled={disabled || waiting}
            variant="primary"
            onClick={() => save()}
          >
            {waiting ? "Ending suspension…" : "Save event"}
          </Button>
        </>
      ) : (
        <p role="status">{reason ?? "Matching…"}</p>
      )}
      {reason && (
        <Button isDisabled={!canRetry} onClick={retry}>
          Try again
        </Button>
      )}
      <Button isDisabled={waiting} variant="secondary" onClick={discard}>
        Discard
      </Button>
    </FullscreenModal>
  );
}
