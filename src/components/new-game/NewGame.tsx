"use client";

import { Selector } from "@astryxdesign/core/Selector";
import { Stack } from "@astryxdesign/core/Stack";
import { useLiveSuspenseQuery } from "@tanstack/react-db";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  activeGameLiveQuery,
  teamPlayersLiveQuery,
  teamsLiveQuery,
} from "@/collections";
import { MatchSyncFailureCallout } from "@/components/MatchSyncFailureCallout";
import { useNewGameForm } from "@/components/new-game/hooks/useNewGameForm";
import { Action as Button, Page } from "@/components/ui/Court";
import { type ClientId, clientIdSchema } from "@/datamodel";
import { MIN_ROSTER_SIZE } from "@/lib/roster/minRosterSize";

function NewGame() {
  const router = useRouter();
  const teams = useLiveSuspenseQuery(teamsLiveQuery);
  const teamPlayers = useLiveSuspenseQuery(teamPlayersLiveQuery);
  const activeGame = useLiveSuspenseQuery(activeGameLiveQuery);

  const [selectedTeamId, setSelectedTeamId] = useState<ClientId | null>(null);

  const rosterCountByTeamId = useMemo(() => {
    const counts = new Map<ClientId, number>();
    for (const player of teamPlayers.data) {
      counts.set(player.teamId, (counts.get(player.teamId) ?? 0) + 1);
    }
    return counts;
  }, [teamPlayers.data]);

  useEffect(() => {
    if (teams.data.length === 0) {
      setSelectedTeamId(null);
      return;
    }

    const selectedTeamStillExists = teams.data.some(
      (team) => team.id === selectedTeamId,
    );

    if (!selectedTeamStillExists) {
      setSelectedTeamId(teams.data[0].id);
    }
  }, [selectedTeamId, teams.data]);

  const activeTeamName = useMemo(() => {
    const activeGameData = activeGame.data;

    if (!activeGameData) {
      return null;
    }

    return (
      teams.data.find((team) => team.id === activeGameData.homeTeamId)?.name ??
      null
    );
  }, [activeGame.data, teams.data]);

  const selectedRosterCount =
    selectedTeamId == null ? 0 : (rosterCountByTeamId.get(selectedTeamId) ?? 0);
  const selectedRosterReady = selectedRosterCount >= MIN_ROSTER_SIZE;
  const hasTeams = teams.data.length > 0;

  const { clearStartError, handleStartNewGame, isStarting, startError } =
    useNewGameForm({
      selectedTeamId,
      rosterReady: selectedRosterReady,
      onStarted: () => router.push("/active-game"),
    });

  return (
    <Page title="New Game">
      <Stack gap={3} maxWidth={520}>
        {activeGame.data ? (
          <>
            <p>Match in progress · {activeTeamName}</p>
            <Button href="/active-game">Resume match</Button>
          </>
        ) : !hasTeams ? (
          <>
            <p>You need a team before you can start a match.</p>
            <Button href="/create-teams">Create team</Button>
          </>
        ) : (
          <>
            <Selector
              label="Home team"
              value={selectedTeamId ?? ""}
              options={teams.data.map((t) => ({ label: t.name, value: t.id }))}
              onChange={(v) => {
                clearStartError();
                setSelectedTeamId(clientIdSchema.parse(v));
              }}
            />
            <p>
              {selectedRosterCount} players · A team needs at least{" "}
              {MIN_ROSTER_SIZE} player
            </p>
            {!selectedRosterReady && (
              <Button href="/create-teams">Add players</Button>
            )}
            <Button
              variant="primary"
              isLoading={isStarting}
              isDisabled={!selectedRosterReady || isStarting}
              onClick={() => void handleStartNewGame()}
            >
              Start Game
            </Button>
          </>
        )}
        {startError && <MatchSyncFailureCallout />}
      </Stack>
    </Page>
  );
}
export default NewGame;
