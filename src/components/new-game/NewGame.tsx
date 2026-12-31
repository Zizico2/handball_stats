"use client";

import { Grid } from "@astryxdesign/core/Grid";
import { Selector } from "@astryxdesign/core/Selector";
import { Stack } from "@astryxdesign/core/Stack";
import { TextInput } from "@astryxdesign/core/TextInput";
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

  const [opponent, setOpponent] = useState("");
  const [side, setSide] = useState("home");
  const [mode, setMode] = useState("match");
  const [duration, setDuration] = useState("30");
  const [custom, setCustom] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [excluded, setExcluded] = useState<ClientId[]>([]);
  const roster = teamPlayers.data
    .filter((p) => p.teamId === selectedTeamId)
    .sort((a, b) => a.number - b.number);
  const squadIds = roster
    .filter((p) => !excluded.includes(p.id))
    .map((p) => p.id);
  const minutes = duration === "custom" ? custom : duration;
  const valid = /^[1-9]\d?$/.test(minutes) && opponent.trim().length <= 80;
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

  const selectedRosterCount = squadIds.length;
  const selectedRosterReady = selectedRosterCount >= MIN_ROSTER_SIZE;
  const hasTeams = teams.data.length > 0;

  const { clearStartError, handleStartNewGame, isStarting, startError } =
    useNewGameForm({
      selectedTeamId,
      rosterReady: selectedRosterReady && valid,
      options: {
        squadIds,
        opponentName: opponent.trim() || "Opponent",
        isHome: side === "home",
        matchMode: mode === "practice" ? "practice" : "match",
        halfDurationMinutes: Number(minutes),
      },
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
              label="Your team"
              value={selectedTeamId ?? ""}
              options={teams.data.map((t) => ({ label: t.name, value: t.id }))}
              onChange={(v) => {
                clearStartError();
                setExcluded([]);
                setSelectedTeamId(clientIdSchema.parse(v));
              }}
            />
            <TextInput
              label="Opponent"
              placeholder="Opponent"
              value={opponent}
              onChange={setOpponent}
            />
            <Grid columns={2} gap={2}>
              <Selector
                label="Playing as"
                value={side}
                options={[
                  { value: "home", label: "Home" },
                  { value: "away", label: "Away" },
                ]}
                onChange={setSide}
              />
              <Selector
                label="Mode"
                value={mode}
                options={[
                  { value: "match", label: "Match" },
                  { value: "practice", label: "Practice" },
                ]}
                onChange={setMode}
              />
            </Grid>
            <Selector
              label="Half length"
              value={duration}
              options={[
                ...["20", "25", "30"].map((value) => ({
                  value,
                  label: `${value} min`,
                })),
                { value: "custom", label: "Custom" },
              ]}
              onChange={setDuration}
            />
            {duration === "custom" && (
              <TextInput
                label="Minutes per half (1–99)"
                value={custom}
                onChange={setCustom}
              />
            )}
            {opponent.trim().length > 80 && (
              <p>Use up to 80 characters for the opponent.</p>
            )}
            <Button
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >{`Match-day squad · ${selectedRosterCount} of ${roster.length} ${expanded ? "▴" : "▾"}`}</Button>
            {expanded && (
              <Grid columns={2} gap={2}>
                {roster.map((p) => (
                  <Button
                    key={p.id}
                    aria-pressed={squadIds.includes(p.id)}
                    variant={squadIds.includes(p.id) ? "primary" : "secondary"}
                    onClick={() =>
                      setExcluded((ids) =>
                        ids.includes(p.id)
                          ? ids.filter((id) => id !== p.id)
                          : [...ids, p.id],
                      )
                    }
                  >{`${squadIds.includes(p.id) ? "✓ " : ""}#${p.number} ${p.name}`}</Button>
                ))}
              </Grid>
            )}
            {roster.length === 0 ? (
              <>
                <p>A team needs at least {MIN_ROSTER_SIZE} player</p>
                <Button href="/create-teams">Add players</Button>
              </>
            ) : (
              !selectedRosterReady && <p>Select at least one player.</p>
            )}
            <Button
              variant="primary"
              isLoading={isStarting}
              isDisabled={!valid || !selectedRosterReady || isStarting}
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
