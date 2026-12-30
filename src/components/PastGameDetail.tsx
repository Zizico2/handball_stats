import { Banner } from "@astryxdesign/core/Banner";
import { Stack } from "@astryxdesign/core/Stack";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { PastGameCsvDownloadButton } from "@/components/PastGameCsvDownloadButton";
import { PastGameEventLog } from "@/components/PastGameEventLog";
import { Action } from "@/components/ui/Court";
import { clientIdSchema } from "@/datamodel";
import { countGoals } from "@/lib/display/countGoals";
import {
  getPastGameLog,
  getPastGamePlayerEventsCsv,
} from "@/server/gameHistory";

function buildRosterNotice(
  hasRosterSnapshot: boolean,
  unresolvedPlayerNumbers: number[],
): {
  status: "info" | "warning";
  title: string;
  description: string;
} | null {
  const missingCount = unresolvedPlayerNumbers.length;
  const missingNumbers = unresolvedPlayerNumbers
    .map((number) => `#${number}`)
    .join(", ");

  if (!hasRosterSnapshot && missingCount > 0) {
    const plural = missingCount === 1 ? "number" : "numbers";
    const verb = missingCount === 1 ? "is" : "are";
    return {
      status: "warning",
      title: "Legacy match roster",
      description: `This match predates roster snapshots, so player names come from the current team roster. Shirt ${plural} ${missingNumbers} ${verb} not on the roster and ${verb} shown by number only.`,
    };
  }

  if (!hasRosterSnapshot) {
    return {
      status: "info",
      title: "Legacy match roster",
      description:
        "This match predates roster snapshots. Player names come from the current team roster and may reflect later edits.",
    };
  }

  if (missingCount > 0) {
    const verb = missingCount === 1 ? "was" : "were";
    return {
      status: "warning",
      title: "Unmatched shirt numbers",
      description: `Recorded events reference ${missingNumbers}, which ${verb} not in the match-day squad snapshot. Those entries are shown by shirt number.`,
    };
  }

  return null;
}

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
  const rosterNotice = buildRosterNotice(
    gameLog.hasRosterSnapshot,
    gameLog.unresolvedPlayerNumbers,
  );

  return (
    <>
      <h1>{gameLog.game.homeTeamName}</h1>
      <p>
        {gameLog.game.createdAt.slice(0, 10)} · {score}{" "}
        {score === 1 ? "goal" : "goals"} · {gameLog.events.length} logged events
        · {gameLog.players.length} players
      </p>
      {rosterNotice ? (
        <Banner
          status={rosterNotice.status}
          title={rosterNotice.title}
          description={rosterNotice.description}
        />
      ) : null}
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
