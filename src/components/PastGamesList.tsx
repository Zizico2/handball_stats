import { List, ListItem } from "@astryxdesign/core/List";
import { scoreLine } from "@/lib/display/score";

import { listPastGames } from "@/server/gameHistory";

export async function PastGamesList() {
  const games = await listPastGames();

  return games.length ? (
    <List>
      {games.map((game) => (
        <ListItem
          key={game.id}
          label={scoreLine(game.homeTeamName, game, {
            us: game.score,
            opponent: game.opponentScore,
          })}
          description={`${game.createdAt.slice(0, 10)} · ${game.eventCount} events`}
          endContent={
            <strong>
              {game.score} {game.score === 1 ? "goal" : "goals"}
            </strong>
          }
          href={`/past-games/${game.id}`}
        />
      ))}
    </List>
  ) : (
    <p>No past games yet</p>
  );
}
