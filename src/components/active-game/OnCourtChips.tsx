import { Stack } from "@astryxdesign/core/Stack";
import { AlertCallout, AlertCalloutButton } from "@/components/ui/AlertCallout";
import type { TeamPlayer } from "@/datamodel";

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
