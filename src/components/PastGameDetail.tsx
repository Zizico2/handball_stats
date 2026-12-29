import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { AppNextLink } from "@/components/AppNextLink";
import { PastGameCsvDownloadButton } from "@/components/PastGameCsvDownloadButton";
import { PastGameEventLog } from "@/components/PastGameEventLog";
import { clientIdSchema } from "@/datamodel";
import { countGoals } from "@/lib/display/countGoals";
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

  const score = countGoals(gameLog.events);

  return (
    <>
      <h1>{gameLog.game.homeTeamName}</h1>
      <p>
        {gameLog.game.createdAt.slice(0, 10)} · {score}{" "}
        {score === 1 ? "goal" : "goals"} · {gameLog.events.length} logged events
        · {gameLog.players.length} players
      </p>{" "}
      <PastGameCsvDownloadButton
        csv={csvPayload?.csv ?? ""}
        fileName={
          csvPayload?.fileName ?? `game-${gameLog.game.id}-player-events.csv`
        }
      />
      <PastGameEventLog events={gameLog.events} players={gameLog.players} />
    </>
  );
}

export function PastGameDetailShell() {
  return (
    <AppNextLink href="/past-games">
      <ArrowLeft />
      Back to past games
    </AppNextLink>
  );
}
