import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { AlertCallout, AlertCalloutButton } from "@/components/ui/AlertCallout";
import type { TeamPlayer } from "@/datamodel";

interface OnCourtChipsProps {
  activePlayerNumbers: Set<number>;
  disqualifiedPlayerNumbers?: ReadonlySet<number>;
  selectedTeamPlayers: TeamPlayer[];
}

export function OnCourtChips({
  activePlayerNumbers,
  disqualifiedPlayerNumbers = new Set(),
  selectedTeamPlayers,
}: OnCourtChipsProps) {
  const onCourtPlayers = selectedTeamPlayers.filter(
    (p) =>
      activePlayerNumbers.has(p.number) &&
      !disqualifiedPlayerNumbers.has(p.number),
  );
  const disqualifiedPlayers = selectedTeamPlayers.filter((p) =>
    disqualifiedPlayerNumbers.has(p.number),
  );

  return (
    <Stack gap={2}>
      <strong>On Court ({activePlayerNumbers.size})</strong>
      <Stack direction="horizontal" wrap="wrap" gap={2}>
        {onCourtPlayers.map((p) => (
          <span data-player={p.number} key={p.id}>
            #{p.number} {p.name.split(" ")[0]}
          </span>
        ))}
      </Stack>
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
