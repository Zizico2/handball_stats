"use client";
import { List, ListItem } from "@astryxdesign/core/List";
import { Section } from "@astryxdesign/core/Section";
import { Stack } from "@astryxdesign/core/Stack";
import { useLiveSuspenseQuery } from "@tanstack/react-db";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import {
  activeGameLiveQuery,
  gamesLiveQuery,
  teamPlayersLiveQuery,
  teamsLiveQuery,
} from "@/collections";
import { resolveHomeHubState } from "@/components/home/resolveHomeHubState";
import { Action as Button, Page } from "@/components/ui/Court";
import type { ClientId } from "@/datamodel";
import {
  formatClockRunningState,
  formatMatchPhase,
} from "@/lib/display/formatMatchPhase";
import { formatClockDigits } from "@/lib/display/formatMatchTime";
import { matchStatusFromClock } from "@/lib/matchControls";
import { useMatchClock } from "@/useMatchClock";

function HomeHub({ initialNowMs }: { initialNowMs: number }) {
  const router = useRouter();
  const teams = useLiveSuspenseQuery(teamsLiveQuery);
  const teamPlayers = useLiveSuspenseQuery(teamPlayersLiveQuery);
  const games = useLiveSuspenseQuery(gamesLiveQuery);
  const activeGame = useLiveSuspenseQuery(activeGameLiveQuery);

  const activeGameData = activeGame.data ?? null;
  const activeTeamName = useMemo(() => {
    if (!activeGameData) {
      return null;
    }
    return (
      teams.data.find((team) => team.id === activeGameData.homeTeamId)?.name ??
      null
    );
  }, [activeGameData, teams.data]);

  const clock = activeGameData?.clock ?? null;
  const matchStatus = matchStatusFromClock(clock);
  const { isRunning, minutes, seconds } = useMatchClock(clock, initialNowMs);

  const readyTeamPlayerCount = useMemo(() => {
    if (teams.data.length === 0) {
      return 0;
    }
    const counts = new Map<ClientId, number>();
    for (const player of teamPlayers.data) {
      counts.set(player.teamId, (counts.get(player.teamId) ?? 0) + 1);
    }
    return Math.max(0, ...teams.data.map((team) => counts.get(team.id) ?? 0));
  }, [teamPlayers.data, teams.data]);

  const recentGames = useMemo(
    () =>
      games.data
        .filter((game) => game.id !== activeGameData?.gameId)
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [activeGameData?.gameId, games.data],
  );

  const recentGame = useMemo(() => {
    const latest = recentGames[0];
    if (!latest) {
      return null;
    }
    const homeTeamName =
      teams.data.find((team) => team.id === latest.homeTeamId)?.name ??
      `Team #${latest.homeTeamId.slice(-8)}`;
    return { id: latest.id, homeTeamName };
  }, [recentGames, teams.data]);

  const hub = resolveHomeHubState({
    teamCount: teams.data.length,
    readyTeamPlayerCount,
    hasActiveGame: activeGameData != null,
    activeTeamName,
    recentGame,
  });

  return (
    <Page title="Home">
      <section data-hub-kind={hub.kind} data-testid="home-hub">
        <Section variant="section" padding={5}>
          <Stack gap={3} align="start">
            <h2>{hub.title}</h2>
            <p>{hub.description}</p>
            {hub.kind === "resume-match" && (
              <p data-testid="home-hub-match-status">
                {formatMatchPhase(matchStatus)} ·{" "}
                {formatClockRunningState(matchStatus, isRunning)} ·{" "}
                {formatClockDigits(minutes, seconds)}
              </p>
            )}
            <Button variant="primary" onClick={() => router.push(hub.ctaHref)}>
              {hub.ctaLabel}
            </Button>
          </Stack>
        </Section>
      </section>
      <h2>Recent games</h2>
      {recentGames.length === 0 && <p>No finished games yet.</p>}
      <List>
        {recentGames.slice(0, 4).map((game) => (
          <ListItem
            key={game.id}
            label={
              teams.data.find((t) => t.id === game.homeTeamId)?.name ??
              "Previous team"
            }
            description={game.createdAt.slice(0, 10)}
            href={`/past-games/${game.id}`}
          />
        ))}
      </List>
    </Page>
  );
}
export default HomeHub;
