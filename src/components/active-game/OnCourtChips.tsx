"use client";

import { Stack, StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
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
import { Action as Button } from "@/components/ui/Court";
import type { TeamPlayer } from "@/datamodel";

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
  activePlayerNumbers: Set<number>;
  selectedTeamPlayers: TeamPlayer[];
}

export function OnCourtChips({
  activePlayerNumbers,
  selectedTeamPlayers,
}: OnCourtChipsProps) {
  return (
    <Stack gap={2}>
      <strong>On Court ({activePlayerNumbers.size})</strong>
      <Stack direction="horizontal" wrap="wrap" gap={2}>
        {selectedTeamPlayers
          .filter((p) => activePlayerNumbers.has(p.number))
          .map((p) => (
            <span data-player={p.number} key={p.id}>
              #{p.number} {p.name.split(" ")[0]}
            </span>
          ))}
      </Stack>
    </Stack>
  );
}

interface ActiveSuspensionsStripProps {
  suspensions: TimedActiveSuspension[];
  getPlayerLabel: (number: number) => string;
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
          const offenderLabel = getPlayerLabel(suspension.offender);
          const serverSuffix =
            suspension.servedBy !== suspension.offender
              ? ` · Served by ${getPlayerLabel(suspension.servedBy)}`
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
