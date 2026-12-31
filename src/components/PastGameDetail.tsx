import { Stack } from "@astryxdesign/core/Stack";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { PastGameCsvDownloadButton } from "@/components/PastGameCsvDownloadButton";
import { PastGameEventLog } from "@/components/PastGameEventLog";

import { Action } from "@/components/ui/Court";
import { clientIdSchema } from "@/datamodel";
import { countGoals } from "@/lib/display/countGoals";
import { matchScore, scoreLine } from "@/lib/display/score";
import {
  getPastGameLog,
  getPastGamePlayerEventsCsv,
} from "@/server/gameHistory";

export async function PastGameDetailContent({
  params,
}: {
  params: Promise<{ gameId: string }>;
}) {
  const resolvedParams = await params;
  const parsedGameId = clientIdSchema.safeParse(resolvedParams.gameId);

  if (!parsedGameId.success) {
    notFound();
  }
  const gameId = parsedGameId.data;

  const [gameLog, csvPayload] = await Promise.all([
    getPastGameLog(gameId),
    getPastGamePlayerEventsCsv(gameId),
  ]);

  if (!gameLog) {
    notFound();
  }

  const result = matchScore(countGoals(gameLog.events), gameLog.matchEvents);
  const score = result.us;

  return (
    <>
      <h1>{gameLog.game.homeTeamName}</h1>
      <strong>
        {scoreLine(gameLog.game.homeTeamName, gameLog.game, result)}
      </strong>
      <p>
        {gameLog.game.createdAt.slice(0, 10)} · {score}{" "}
        {score === 1 ? "goal" : "goals"} ·{" "}
        {gameLog.events.length + gameLog.matchEvents.length} logged events ·{" "}
        {gameLog.players.length} players
      </p>
      <PastGameCsvDownloadButton
        csv={csvPayload?.csv ?? ""}
        fileName={
          csvPayload?.fileName ?? `game-${gameLog.game.id}-player-events.csv`
        }
      />

      <PastGameEventLog
        matchEvents={gameLog.matchEvents}
        events={gameLog.events}
        players={gameLog.players}
      />
    </>
  );
}

export function PastGameDetailShell() {
  return (
    <Stack align="start">
      <Action
        variant="ghost"
        href="/past-games"
        icon={<ArrowLeft size={20} aria-hidden />}
      >
        Back to past games
      </Action>
    </Stack>
  );
}
