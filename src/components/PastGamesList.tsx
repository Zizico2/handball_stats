import { List, ListItem } from "@astryxdesign/core/List";

import { listPastGames } from "@/server/gameHistory";

export async function PastGamesList() {
  const games = await listPastGames();

  return games.length ? (
    <List>
      {games.map((game) => (
        <ListItem
          key={game.id}
          label={<span>{game.homeTeamName}</span>}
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
