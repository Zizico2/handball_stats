"use client";

import { Grid } from "@astryxdesign/core/Grid";
import { Stack, StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import {
  borderVars,
  colorVars,
  radiusVars,
} from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import {
  type ActiveSuspension,
  formatSuspensionCountdown,
  type TimedActiveSuspension,
} from "@/components/active-game/utils/activeSuspensions";
import { AlertCallout, AlertCalloutButton } from "@/components/ui/AlertCallout";
import { Action as Button, PlayerLabel } from "@/components/ui/Court";
import type { ClientId, TeamPlayer } from "@/datamodel";

const styles = stylex.create({
  suspensionRow: {
    backgroundColor: colorVars["--color-warning-muted"],
    borderWidth: borderVars["--border-width"],
    borderStyle: "solid",
    borderColor: colorVars["--color-border-warning"],
    borderRadius: radiusVars["--radius-element"],
  },
  expiredRow: {
    backgroundColor: colorVars["--color-error-muted"],
    borderColor: colorVars["--color-border-error"],
  },
  disqualifiedLabel: {
    color: colorVars["--color-text-error"],
  },
});

interface OnCourtChipsProps {
  activePlayerIds: Set<ClientId>;
  disqualifiedPlayerIds?: ReadonlySet<ClientId>;
  selectedTeamPlayers: TeamPlayer[];
  disabled?: boolean;
  inert?: boolean;
  grid?: boolean;
  onSelectPlayer?: (player: TeamPlayer) => void;
}

export function OnCourtChips({
  activePlayerIds,
  disqualifiedPlayerIds = new Set(),
  selectedTeamPlayers,
  disabled = false,
  inert = false,
  grid = false,
  onSelectPlayer,
}: OnCourtChipsProps) {
  const onCourtPlayers = selectedTeamPlayers
    .filter(
      (p) => activePlayerIds.has(p.id) && !disqualifiedPlayerIds.has(p.id),
    )
    .sort((a, b) => a.number - b.number);
  const disqualifiedPlayers = selectedTeamPlayers
    .filter((p) => disqualifiedPlayerIds.has(p.id))
    .sort((a, b) => a.number - b.number);

  return (
    <Stack gap={2} inert={inert || undefined} aria-hidden={inert || undefined}>
      <strong>On Court ({onCourtPlayers.length})</strong>
      {grid && onSelectPlayer ? (
        <Grid columns={3} gap={2}>
          {onCourtPlayers.map((p) => (
            <Button
              key={p.id}
              tile
              data-player={p.number}
              aria-label={`Quick actions for #${p.number} ${p.name}`}
              variant="secondary"
              isDisabled={disabled}
              onClick={() => onSelectPlayer(p)}
            >
              <PlayerLabel number={p.number} name={p.name.split(" ")[0]} />
            </Button>
          ))}
        </Grid>
      ) : (
        <Stack direction="horizontal" wrap="wrap" gap={1.5}>
          {onCourtPlayers.map((p) =>
            onSelectPlayer ? (
              <Button
                key={p.id}
                data-player={p.number}
                aria-label={`Quick actions for #${p.number} ${p.name}`}
                size="sm"
                variant="secondary"
                isDisabled={disabled}
                onClick={() => onSelectPlayer(p)}
              >
                {`#${p.number} ${p.name.split(" ")[0]}`}
              </Button>
            ) : (
              <span data-player={p.number} key={p.id}>
                #{p.number} {p.name.split(" ")[0]}
              </span>
            ),
          )}
        </Stack>
      )}
      {disqualifiedPlayers.length > 0 ? (
        <Stack gap={1}>
          <Text type="supporting" color="secondary" weight="semibold">
            Red Card ({disqualifiedPlayers.length})
          </Text>
          <Stack direction="horizontal" wrap="wrap" gap={1}>
            {disqualifiedPlayers.map((p) => (
              <Token
                key={p.id}
                size="sm"
                color="red"
                label={`#${p.number} ${p.name.split(" ")[0]}`}
              />
            ))}
          </Stack>
        </Stack>
      ) : null}
    </Stack>
  );
}

interface ActiveSuspensionsStripProps {
  suspensions: TimedActiveSuspension[];
  getPlayerLabel: (playerId: ClientId) => string;
  canEnd: boolean;
  endDisabled: boolean;
  onEndSuspension: (suspension: ActiveSuspension) => Promise<boolean>;
}

export function ActiveSuspensionsStrip({
  suspensions,
  getPlayerLabel,
  canEnd,
  endDisabled,
  onEndSuspension,
}: ActiveSuspensionsStripProps) {
  const [endingSuspensionId, setEndingSuspensionId] = useState<string | null>(
    null,
  );

  if (suspensions.length === 0) {
    return null;
  }

  const handleEnd = async (suspension: ActiveSuspension) => {
    if (endingSuspensionId !== null) {
      return;
    }
    setEndingSuspensionId(suspension.id);
    try {
      await onEndSuspension(suspension);
    } finally {
      setEndingSuspensionId(null);
    }
  };

  return (
    <Stack
      as="section"
      aria-label="Active suspensions"
      data-testid="active-suspensions"
      gap={2}
    >
      <Text type="label" weight="semibold" display="block">
        Active Suspensions ({suspensions.length})
      </Text>
      <Stack gap={1.5}>
        {suspensions.map((suspension) => {
          const offenderLabel = getPlayerLabel(suspension.offenderId);
          const serverSuffix =
            suspension.servedById !== suspension.offenderId
              ? ` · Served by ${getPlayerLabel(suspension.servedById)}`
              : "";
          const countdownText = suspension.isExpired
            ? "0:00 · Ready to end"
            : formatSuspensionCountdown(suspension.remainingSeconds);

          return (
            <Stack
              key={suspension.id}
              data-testid="active-suspension-item"
              direction="horizontal"
              align="center"
              justify="between"
              gap={2}
              padding={2}
              xstyle={[
                styles.suspensionRow,
                suspension.isExpired && styles.expiredRow,
              ]}
            >
              <StackItem size="fill">
                <Stack gap={0.5}>
                  <Text type="label" display="block">
                    {offenderLabel}
                    {serverSuffix}
                  </Text>
                  <Stack
                    direction="horizontal"
                    wrap="wrap"
                    gap={1.5}
                    align="center"
                  >
                    <Text
                      type="supporting"
                      hasTabularNumbers
                      data-testid="suspension-countdown"
                    >
                      {countdownText}
                    </Text>
                    {suspension.isThirdSuspension ? (
                      <Text
                        type="supporting"
                        weight="semibold"
                        xstyle={styles.disqualifiedLabel}
                      >
                        3rd · Disqualified
                      </Text>
                    ) : null}
                  </Stack>
                </Stack>
              </StackItem>
              {canEnd ? (
                <StackItem size="static">
                  <Button
                    size="sm"
                    variant={suspension.isExpired ? "primary" : "secondary"}
                    aria-label={`End suspension for ${offenderLabel}`}
                    isDisabled={endDisabled || endingSuspensionId !== null}
                    isLoading={endingSuspensionId === suspension.id}
                    onClick={() => {
                      void handleEnd(suspension);
                    }}
                  >
                    End
                  </Button>
                </StackItem>
              ) : null}
            </Stack>
          );
        })}
      </Stack>
    </Stack>
  );
}

interface StartingLineupPromptProps {
  onSetStartingLineup: () => void;
}

export function StartingLineupPrompt({
  onSetStartingLineup,
}: StartingLineupPromptProps) {
  return (
    <Stack gap={2} data-testid="starting-lineup-prompt">
      <AlertCallout
        variant="warning"
        action={
          <AlertCalloutButton onPress={onSetStartingLineup}>
            Set Starting Lineup
          </AlertCalloutButton>
        }
      >
        Starting lineup is not defined yet. Set the starting players to enable
        accurate tracking of who is on court.
      </AlertCallout>
    </Stack>
  );
}
