import { Hono } from "hono";
import type { ApiEnv } from "@/server/api/types";
import { activeGameRoutes } from "./activeGame";
import { gamePlayersRoutes } from "./gamePlayers";
import { gamesRoutes } from "./games";
import { matchClockRoutes } from "./matchClock";
import { playerEventsRoutes } from "./playerEvents";
import { quickSubPairsRoutes } from "./quickSubPairs";
import { teamPlayersRoutes } from "./teamPlayers";
import { teamsRoutes } from "./teams";

export const collectionsRoutes = new Hono<ApiEnv>()
  .route("/player-events", playerEventsRoutes)
  .route("/teams", teamsRoutes)
  .route("/team-players", teamPlayersRoutes)
  .route("/game-players", gamePlayersRoutes)
  .route("/quick-sub-pairs", quickSubPairsRoutes)
  .route("/games", gamesRoutes)
  .route("/match-clock", matchClockRoutes)
  .route("/active-game", activeGameRoutes);
