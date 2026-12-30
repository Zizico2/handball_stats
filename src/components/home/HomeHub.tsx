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
  pauseTogglesLiveQuery,
  teamPlayersLiveQuery,
  teamsLiveQuery,
} from "@/collections";
import { resolveHomeHubState } from "@/components/home/resolveHomeHubState";
import { Action as Button, Page } from "@/components/ui/Court";
import type { ClientId } from "@/datamodel";
import type { MatchStatus } from "@/inGameControlsAtoms";
import {
  formatClockRunningState,
  formatMatchPhase,
} from "@/lib/display/formatMatchPhase";
import { formatClockDigits } from "@/lib/display/formatMatchTime";
import { buildMatchClockSnapshot } from "@/lib/matchClockLogic";
import { useNow } from "@/useNow";

function matchStatusFromGame(game: {
  firstHalfStartedAtMs: number | null;
  halftimeStartedAtMs: number | null;
  secondHalfStartedAtMs: number | null;
}): MatchStatus | null {
  if (game.secondHalfStartedAtMs != null) {
    return "secondHalf";
  }
  if (game.halftimeStartedAtMs != null) {
    return "halftime";
  }
  if (game.firstHalfStartedAtMs != null) {
    return "firstHalf";
  }
  return null;
}

function HomeHub({ initialNowMs }: { initialNowMs: number }) {
  const router = useRouter();
  const teams = useLiveSuspenseQuery(teamsLiveQuery);
  const teamPlayers = useLiveSuspenseQuery(teamPlayersLiveQuery);
  const games = useLiveSuspenseQuery(gamesLiveQuery);
  const activeGame = useLiveSuspenseQuery(activeGameLiveQuery);
  const pauseToggles = useLiveSuspenseQuery(pauseTogglesLiveQuery);

  const activeGameData = activeGame.data ?? null;
  const activeGameRecord = useMemo(() => {
    if (!activeGameData) {
      return null;
    }
    return games.data.find((game) => game.id === activeGameData.gameId) ?? null;
  }, [activeGameData, games.data]);

  const activeTeamName = useMemo(() => {
    if (!activeGameData) {
      return null;
    }
    return (
      teams.data.find((team) => team.id === activeGameData.homeTeamId)?.name ??
      null
    );
  }, [activeGameData, teams.data]);

  const matchStatus = activeGameRecord
    ? matchStatusFromGame({
        firstHalfStartedAtMs: activeGameRecord.firstHalfStartedAtMs ?? null,
        halftimeStartedAtMs: activeGameRecord.halftimeStartedAtMs ?? null,
        secondHalfStartedAtMs: activeGameRecord.secondHalfStartedAtMs ?? null,
      })
    : null;

  const isRunning = useMemo(() => {
    if (
      !activeGameRecord ||
      matchStatus === null ||
      matchStatus === "halftime"
    ) {
      return false;
    }
    const halfToggles = pauseToggles.data.filter(
      (toggle) =>
        toggle.gameId === activeGameRecord.id && toggle.half === matchStatus,
    );
    return halfToggles.length % 2 === 0;
  }, [activeGameRecord, matchStatus, pauseToggles.data]);

  const clockIsTicking = Boolean(
    activeGameRecord &&
      matchStatus !== null &&
      matchStatus !== "halftime" &&
      isRunning,
  );
  const nowMs = useNow(clockIsTicking, 1000, 0, initialNowMs);

  const clockDigits = useMemo(() => {
    if (!activeGameRecord) {
      return formatClockDigits(0, 0);
    }
    const snapshot = buildMatchClockSnapshot({
      gameId: activeGameRecord.id,
      nowMs,
      firstHalfStartedAtMs: activeGameRecord.firstHalfStartedAtMs ?? null,
      halftimeStartedAtMs: activeGameRecord.halftimeStartedAtMs ?? null,
      secondHalfStartedAtMs: activeGameRecord.secondHalfStartedAtMs ?? null,
      pauseToggles: pauseToggles.data
        .filter((toggle) => toggle.gameId === activeGameRecord.id)
        .map((toggle) => ({
          half: toggle.half,
          toggledAtMs: toggle.toggledAtMs,
        })),
    });
    const total = snapshot.activeElapsedSeconds;
    return formatClockDigits(Math.floor(total / 60), total % 60);
  }, [activeGameRecord, nowMs, pauseToggles.data]);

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

  const recentGame = useMemo(() => {
    const activeId = activeGameData?.gameId;
    const past = games.data
      .filter((game) => game.id !== activeId)
      .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
    const latest = past[0];
    if (!latest) {
      return null;
    }
    const homeTeamName =
      teams.data.find((team) => team.id === latest.homeTeamId)?.name ??
      `Team #${latest.homeTeamId.slice(-8)}`;
    return { id: latest.id, homeTeamName };
  }, [activeGameData?.gameId, games.data, teams.data]);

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
                {clockDigits}
              </p>
            )}
            <Button variant="primary" onClick={() => router.push(hub.ctaHref)}>
              {hub.ctaLabel}
            </Button>
          </Stack>
        </Section>
      </section>
      <h2>Recent games</h2>
      <List>
        {games.data
          .filter((g) => g.id !== activeGameData?.gameId)
          .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 4)
          .map((game) => (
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
