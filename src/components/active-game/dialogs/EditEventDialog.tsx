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
  type PatchPlayerEventBody,
  type PlayerEvent,
  type ShotAim,
  type ShotDirection,
  type ShotPosition,
  shotAimSchema,
  shotPosition,
  type TeamPlayer,
} from "@/datamodel";
import { eventLabels } from "@/lib/display/eventLabels";
import { formatMatchTime } from "@/lib/display/formatMatchTime";

const SHOT_AIM_LABELS: Record<ShotAim, string> = {
  TopLeft: "Top left",
  TopCenter: "Top center",
  TopRight: "Top right",
  MiddleLeft: "Middle left",
  MiddleCenter: "Middle center",
  MiddleRight: "Middle right",
  BottomLeft: "Bottom left",
  BottomCenter: "Bottom center",
  BottomRight: "Bottom right",
};

const SHOT_OUTCOMES: {
  key: string;
  label: string;
  goal: boolean;
  direction: ShotDirection;
}[] = [
  { key: "goal", label: "Goal", goal: true, direction: "OnTarget" },
  { key: "saved", label: "Saved", goal: false, direction: "OnTarget" },
  {
    key: "offTarget",
    label: "Off target",
    goal: false,
    direction: "OffTarget",
  },
  { key: "blocked", label: "Blocked", goal: false, direction: "Blocked" },
  { key: "post", label: "Post", goal: false, direction: "Post" },
];

function formatPositionLabel(pos: ShotPosition): string {
  return pos
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^[a-z]/, (letter) => letter.toUpperCase());
}

export function isEditablePlayerEvent(event: PlayerEvent): boolean {
  return (
    event.eventType !== "startingPlayer" &&
    event.eventType !== "twoMinuteSuspensionEnded"
  );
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
  const [goal, setGoal] = useState<boolean>(
    event.eventType === "shot" ? event.event.goal : false,
  );
  const [direction, setDirection] = useState<ShotDirection>(
    event.eventType === "shot" ? event.event.direction : "OnTarget",
  );
  const [position, setPosition] = useState<ShotPosition | null>(
    event.eventType === "shot" ? event.event.position : null,
  );
  const [aim, setAim] = useState<ShotAim | undefined>(
    event.eventType === "shot" ? event.event.aim : undefined,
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
    event.eventType === "shot" && event.event.goal && !canRemoveGoal;
  const changingGoalOffBlocked = goalRemovalBlocked && !goal;

  const isDirty = (() => {
    if (playerId !== event.playerId) return true;
    if (event.eventType === "shot") {
      return (
        goal !== event.event.goal ||
        direction !== event.event.direction ||
        position !== event.event.position ||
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
    event.event.position === null &&
    event.event.aim === undefined
      ? "Add shot details"
      : `Edit ${eventLabels[event.eventType as keyof typeof eventLabels] ?? event.eventType}`;

  const handleSave = async () => {
    if (!isValid || !isDirty || isSaving) return;
    let body: PatchPlayerEventBody;
    if (event.eventType === "shot") {
      body = {
        eventType: "shot",
        playerId,
        event: {
          goal,
          direction,
          position,
          ...(direction === "OnTarget" && aim ? { aim } : {}),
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
      event.eventType !== "startingPlayer" &&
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
          {formatMatchTime(event.ellapsed_seconds)} ·{" "}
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
                {SHOT_OUTCOMES.map((outcome) => {
                  const selected =
                    goal === outcome.goal && direction === outcome.direction;
                  return (
                    <Button
                      key={outcome.key}
                      variant={selected ? "primary" : "secondary"}
                      isDisabled={goalRemovalBlocked && !outcome.goal}
                      onClick={() => {
                        setGoal(outcome.goal);
                        setDirection(outcome.direction);
                        if (outcome.direction !== "OnTarget") {
                          setAim(undefined);
                        }
                      }}
                    >
                      {outcome.label}
                    </Button>
                  );
                })}
              </Grid>
            </Stack>

            <Stack gap={1}>
              <Text type="label" weight="semibold">
                Shot position
              </Text>
              <Grid columns={2} gap={1.5}>
                <Button
                  variant={position === null ? "primary" : "secondary"}
                  onClick={() => setPosition(null)}
                >
                  Unknown
                </Button>
                {shotPosition.options.map((option) => (
                  <Button
                    key={option}
                    variant={position === option ? "primary" : "secondary"}
                    onClick={() => setPosition(option)}
                  >
                    {formatPositionLabel(option)}
                  </Button>
                ))}
              </Grid>
            </Stack>

            {direction === "OnTarget" && (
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
                          current === sector ? undefined : sector,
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
