"use client";

import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Grid } from "@astryxdesign/core/Grid";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { useState } from "react";
import { formatHalfLabel } from "@/components/event-log/eventDisplay";
import { Action as Button, Picker } from "@/components/ui/Court";
import { PlayerSelect } from "@/components/ui/PlayerSelect";
import {
  type ClientId,
  isShotOnTarget,
  type PatchPlayerEventBody,
  type PlayerEvent,
  type ShotAim,
  type ShotOutcome,
  type ShotSituation,
  type ShotZone,
  shotAimSchema,
  shotOutcomeSchema,
  shotSituationHasZone,
  shotSituationSchema,
  shotZoneSchema,
  type TeamPlayer,
} from "@/datamodel";
import {
  eventLabels,
  SHOT_AIM_LABELS,
  SHOT_OUTCOME_LABELS,
  SHOT_SITUATION_LABELS,
  SHOT_ZONE_LABELS,
} from "@/lib/display/eventLabels";
import { formatMatchTime } from "@/lib/display/formatMatchTime";

export function isEditablePlayerEvent(event: PlayerEvent): boolean {
  return event.eventType !== "twoMinuteSuspensionEnded";
}

interface EditEventDialogProps {
  event: PlayerEvent | null;
  players: TeamPlayer[];
  disqualifiedPlayerIds: ReadonlySet<ClientId>;
  endedSuspensionIds: ReadonlySet<ClientId>;
  canRemoveGoal: boolean;
  isSaving: boolean;
  onSave: (eventId: ClientId, body: PatchPlayerEventBody) => Promise<boolean>;
  onDelete: (eventId: ClientId) => Promise<boolean>;
  onClose: () => void;
}

export function EditEventDialog({
  event,
  players,
  disqualifiedPlayerIds,
  endedSuspensionIds,
  canRemoveGoal,
  isSaving,
  onSave,
  onDelete,
  onClose,
}: EditEventDialogProps) {
  if (!event || !isEditablePlayerEvent(event)) return null;

  return (
    <EditEventDialogContent
      key={event.id}
      event={event}
      players={players}
      disqualifiedPlayerIds={disqualifiedPlayerIds}
      endedSuspensionIds={endedSuspensionIds}
      canRemoveGoal={canRemoveGoal}
      isSaving={isSaving}
      onSave={onSave}
      onDelete={onDelete}
      onClose={onClose}
    />
  );
}

function EditEventDialogContent({
  event,
  players,
  disqualifiedPlayerIds,
  endedSuspensionIds,
  canRemoveGoal,
  isSaving,
  onSave,
  onDelete,
  onClose,
}: Omit<EditEventDialogProps, "event"> & { event: PlayerEvent }) {
  const [playerId, setPlayerId] = useState<ClientId>(event.playerId);
  const [playerInId, setPlayerInId] = useState<ClientId | null>(
    event.eventType === "substitution" ? event.event.playerInId : null,
  );
  const [servedById, setServedById] = useState<ClientId | null>(
    event.eventType === "twoMinuteSuspension" ? event.event.servedById : null,
  );
  const [outcome, setOutcome] = useState<ShotOutcome>(
    event.eventType === "shot" ? event.event.outcome : "goal",
  );
  const [situation, setSituation] = useState<ShotSituation | null>(
    event.eventType === "shot" ? event.event.situation : null,
  );
  const [zone, setZone] = useState<ShotZone | null>(
    event.eventType === "shot" ? event.event.zone : null,
  );
  const [aim, setAim] = useState<ShotAim | null>(
    event.eventType === "shot" ? event.event.aim : null,
  );
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const suspensionAlreadyEnded =
    event.eventType === "twoMinuteSuspension" &&
    endedSuspensionIds.has(event.id);

  // Exclude disqualified players unless already assigned to this event.
  const eligiblePlayers = (keepId: ClientId | null) =>
    players.filter(
      (player) => player.id === keepId || !disqualifiedPlayerIds.has(player.id),
    );

  const goalRemovalBlocked =
    event.eventType === "shot" &&
    event.event.outcome === "goal" &&
    !canRemoveGoal;
  const changingGoalOffBlocked = goalRemovalBlocked && outcome !== "goal";

  const isDirty = (() => {
    if (playerId !== event.playerId) return true;
    if (event.eventType === "shot") {
      return (
        outcome !== event.event.outcome ||
        situation !== event.event.situation ||
        zone !== event.event.zone ||
        aim !== event.event.aim
      );
    }
    if (event.eventType === "substitution") {
      return playerInId !== event.event.playerInId;
    }
    if (event.eventType === "twoMinuteSuspension") {
      return servedById !== event.event.servedById;
    }
    return false;
  })();

  const isValid = (() => {
    if (changingGoalOffBlocked) return false;
    if (event.eventType === "substitution") {
      return playerInId !== null && playerInId !== playerId;
    }
    if (event.eventType === "twoMinuteSuspension") {
      return (
        servedById !== null &&
        (!suspensionAlreadyEnded || playerId === event.playerId)
      );
    }
    return true;
  })();

  const title =
    event.eventType === "shot" &&
    event.event.situation === null &&
    event.event.zone === null &&
    event.event.aim === null
      ? "Add shot details"
      : `Edit ${eventLabels[event.eventType]}`;

  const handleSave = async () => {
    if (!isValid || !isDirty || isSaving) return;
    let body: PatchPlayerEventBody;
    if (event.eventType === "shot") {
      const normalizedZone = shotSituationHasZone(situation) ? zone : null;
      const normalizedAim = isShotOnTarget(outcome) ? aim : null;
      body = {
        eventType: "shot",
        playerId,
        event: {
          outcome,
          situation,
          zone: normalizedZone,
          aim: normalizedAim,
        },
      };
    } else if (event.eventType === "substitution" && playerInId) {
      body = {
        eventType: "substitution",
        playerId,
        event: { playerInId },
      };
    } else if (event.eventType === "twoMinuteSuspension" && servedById) {
      body = {
        eventType: "twoMinuteSuspension",
        playerId,
        event: { servedById },
      };
    } else if (
      event.eventType !== "twoMinuteSuspensionEnded" &&
      event.eventType !== "substitution" &&
      event.eventType !== "twoMinuteSuspension"
    ) {
      body = {
        eventType: event.eventType,
        playerId,
      };
    } else {
      return;
    }
    const saved = await onSave(event.id, body);
    if (saved) {
      onClose();
    }
  };

  return (
    <>
      <Picker
        isOpen
        onClose={() => {
          if (!isSaving) onClose();
        }}
        title={title}
        footer={
          <Grid columns={2} gap={2}>
            <Button
              variant="destructive"
              isDisabled={isSaving || goalRemovalBlocked}
              onClick={() => setDeleteConfirmOpen(true)}
            >
              Delete play
            </Button>
            <Button
              variant="primary"
              isDisabled={isSaving || !isDirty || !isValid}
              isLoading={isSaving}
              onClick={() => {
                void handleSave();
              }}
            >
              Save changes
            </Button>
          </Grid>
        }
      >
        <Text type="supporting">
          {formatMatchTime(event.elapsedSeconds)} ·{" "}
          {formatHalfLabel(event.half)}
        </Text>

        {event.eventType === "substitution" ? (
          <Stack gap={2}>
            <PlayerSelect
              label="Player leaving"
              players={eligiblePlayers(event.playerId)}
              value={playerId}
              excludePlayerId={playerInId}
              onChange={(value) => {
                if (value) setPlayerId(value);
              }}
            />
            <PlayerSelect
              label="Player entering"
              players={eligiblePlayers(event.event.playerInId)}
              value={playerInId}
              excludePlayerId={playerId}
              onChange={setPlayerInId}
            />
          </Stack>
        ) : event.eventType === "twoMinuteSuspension" ? (
          <Stack gap={2}>
            {!suspensionAlreadyEnded ? (
              <PlayerSelect
                label="Player"
                players={eligiblePlayers(event.playerId)}
                value={playerId}
                onChange={(value) => {
                  if (value) setPlayerId(value);
                }}
              />
            ) : (
              <Text type="supporting">
                Player cannot be changed after the suspension has ended.
              </Text>
            )}
            <PlayerSelect
              label="Served by"
              players={eligiblePlayers(event.event.servedById)}
              value={servedById}
              onChange={setServedById}
            />
          </Stack>
        ) : (
          <PlayerSelect
            label="Player"
            players={eligiblePlayers(event.playerId)}
            value={playerId}
            onChange={(value) => {
              if (value) setPlayerId(value);
            }}
          />
        )}

        {event.eventType === "shot" && (
          <Stack gap={3}>
            <Stack gap={1}>
              <Text type="label" weight="semibold">
                Outcome
              </Text>
              <Grid columns={3} gap={1.5}>
                {shotOutcomeSchema.options.map((option) => (
                  <Button
                    key={option}
                    variant={outcome === option ? "primary" : "secondary"}
                    isDisabled={goalRemovalBlocked && option !== "goal"}
                    onClick={() => {
                      setOutcome(option);
                      if (!isShotOnTarget(option)) {
                        setAim(null);
                      }
                    }}
                  >
                    {SHOT_OUTCOME_LABELS[option]}
                  </Button>
                ))}
              </Grid>
            </Stack>

            <Stack gap={1}>
              <Text type="label" weight="semibold">
                Situation
              </Text>
              <Grid columns={2} gap={1.5}>
                <Button
                  variant={situation === null ? "primary" : "secondary"}
                  onClick={() => setSituation(null)}
                >
                  Not set
                </Button>
                {shotSituationSchema.options.map((option) => (
                  <Button
                    key={option}
                    variant={situation === option ? "primary" : "secondary"}
                    onClick={() => {
                      setSituation(option);
                      if (!shotSituationHasZone(option)) {
                        setZone(null);
                      }
                    }}
                  >
                    {SHOT_SITUATION_LABELS[option]}
                  </Button>
                ))}
              </Grid>
            </Stack>

            {shotSituationHasZone(situation) && (
              <Stack gap={1}>
                <Text type="label" weight="semibold">
                  Court zone
                </Text>
                <Grid columns={2} gap={1.5}>
                  <Button
                    variant={zone === null ? "primary" : "secondary"}
                    onClick={() => setZone(null)}
                  >
                    Not set
                  </Button>
                  {shotZoneSchema.options.map((option) => (
                    <Button
                      key={option}
                      variant={zone === option ? "primary" : "secondary"}
                      onClick={() => setZone(option)}
                    >
                      {SHOT_ZONE_LABELS[option]}
                    </Button>
                  ))}
                </Grid>
              </Stack>
            )}

            {isShotOnTarget(outcome) && (
              <Stack gap={1}>
                <Text type="label" weight="semibold">
                  Goal target (optional)
                </Text>
                <Grid columns={3} gap={1}>
                  {shotAimSchema.options.map((sector) => (
                    <Button
                      key={sector}
                      variant={aim === sector ? "primary" : "secondary"}
                      aria-label={SHOT_AIM_LABELS[sector]}
                      aria-pressed={aim === sector}
                      onClick={() =>
                        setAim((current) =>
                          current === sector ? null : sector,
                        )
                      }
                    >
                      {SHOT_AIM_LABELS[sector]}
                    </Button>
                  ))}
                </Grid>
              </Stack>
            )}
          </Stack>
        )}

        {goalRemovalBlocked && (
          <Text type="supporting">
            Adjust the reconciled scoreboard before removing this goal.
          </Text>
        )}
      </Picker>

      <AlertDialog
        isOpen={deleteConfirmOpen}
        onOpenChange={(open) => {
          if (!isSaving) setDeleteConfirmOpen(open);
        }}
        title="Delete this play?"
        description="Removes only this event from the match log. Later plays stay intact."
        actionLabel="Delete play"
        actionVariant="destructive"
        isActionLoading={isSaving}
        onAction={async () => {
          const deleted = await onDelete(event.id);
          if (deleted) {
            setDeleteConfirmOpen(false);
            onClose();
          }
        }}
      />
    </>
  );
}
