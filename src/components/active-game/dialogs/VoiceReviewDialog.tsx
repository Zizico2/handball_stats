import { Button, Typography } from "@heroui/react";
import { MatchSyncFailureCallout } from "@/components/MatchSyncFailureCallout";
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
      <Typography.Paragraph>
        Heard: {transcript || "nothing"}
      </Typography.Paragraph>
      <MatchSyncFailureCallout />
      {error && <p role="alert">{error}</p>}
      {summary ? (
        <>
          <Typography.Paragraph className="font-bold">
            {summary}
          </Typography.Paragraph>
          {notes.map((note) => (
            <Typography.Paragraph key={note} color="muted">
              {note}
            </Typography.Paragraph>
          ))}
          <Button
            isDisabled={disabled || waiting}
            variant="primary"
            onPress={() => save()}
          >
            {waiting ? "Ending suspension…" : "Save event"}
          </Button>
        </>
      ) : (
        <p role="status">{reason ?? "Matching…"}</p>
      )}
      {reason && (
        <Button isDisabled={!canRetry} onPress={retry}>
          Try again
        </Button>
      )}
      <Button isDisabled={waiting} variant="secondary" onPress={discard}>
        Discard
      </Button>
    </FullscreenModal>
  );
}
