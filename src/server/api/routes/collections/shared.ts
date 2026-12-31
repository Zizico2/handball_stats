import {
  activeGameSchema,
  gameSchema,
  newPlayerNumberSchema,
  playerEventSchema,
  quickSubPairSchema,
  teamPlayerSchema,
  teamSchema,
} from "@/datamodel";

export const idsSchema = teamSchema.shape.id.array();
export const activeGameIdsSchema = activeGameSchema.shape.id.array();
export const playerEventsArraySchema = playerEventSchema.array();
export const teamsArraySchema = teamSchema.array();
export const teamPlayersArraySchema = teamPlayerSchema
  .extend({
    name: teamPlayerSchema.shape.name.trim().min(1),
    number: newPlayerNumberSchema,
  })
  .array()
  .min(1);
export const quickSubPairsArraySchema = quickSubPairSchema.array();
export const gamesArraySchema = gameSchema.array();
export const activeGameArraySchema = activeGameSchema
  .omit({ clock: true })
  .array();
