import z from "zod";

export const clientIdSchema = z.uuidv4().brand<"ClientId">();
export type ClientId = z.infer<typeof clientIdSchema>;

export const matchHalfSchema = z.enum(["firstHalf", "secondHalf"]);
export type MatchHalf = z.infer<typeof matchHalfSchema>;

export const shotPosition = z.enum([
  "9m+",
  "6m+",
  "penetration",
  "rightWing",
  "leftWing",
  "pivot",
  "other",
]);

export type ShotPosition = z.infer<typeof shotPosition>;

/** Target sector on the goal (3×3), from the shooter's perspective. */
export const shotAimSchema = z.enum([
  "TopLeft",
  "TopCenter",
  "TopRight",
  "MiddleLeft",
  "MiddleCenter",
  "MiddleRight",
  "BottomLeft",
  "BottomCenter",
  "BottomRight",
]);
export type ShotAim = z.infer<typeof shotAimSchema>;

export const shotDirectionSchema = z.enum([
  "OnTarget",
  "OffTarget",
  "Blocked",
  /** Hit the frame (post or bar)—not split by left/right/top. */
  "Post",
]);
export type ShotDirection = z.infer<typeof shotDirectionSchema>;

export const shotDirectionFieldsSchema = z
  .object({
    direction: shotDirectionSchema,
    aim: shotAimSchema.optional(),
  })
  .refine(
    ({ direction, aim }) => aim === undefined || direction === "OnTarget",
    {
      error: "Aim may only be recorded for on-target shots",
      path: ["aim"],
    },
  );

export type ShotDirectionFields = z.infer<typeof shotDirectionFieldsSchema>;

export const baseShotSchema = z.object({
  goal: z.boolean(),
  position: shotPosition,
});

export const shotSchema = shotDirectionFieldsSchema
  .safeExtend(baseShotSchema.shape)
  .refine(({ direction, goal }) => !goal || direction === "OnTarget", {
    error: "A goal must be on target",
    path: ["goal"],
  });

export type Shot = z.infer<typeof shotSchema>;

// Older rosters may contain negative numbers. Keep them readable, and require
// nonnegative numbers only when a player is created.
export const playerSchema = z.int();
export const newPlayerNumberSchema = playerSchema.nonnegative();
export type Player = z.infer<typeof playerSchema>;

export const basePlayerEventSchema = z.object({
  id: clientIdSchema,
  sequence: z.int().positive().nullable().default(null),
  player: playerSchema,
  playerId: clientIdSchema.optional(),
  game_id: clientIdSchema,
  ellapsed_seconds: z.number(),
  half: matchHalfSchema,
});
export type EventStamp = Pick<
  BasePlayerEvent,
  "game_id" | "half" | "ellapsed_seconds"
>;
export type BasePlayerEvent = z.infer<typeof basePlayerEventSchema>;

function simpleDraft<T extends string, G extends string>(
  eventType: T,
  eventGroup: G,
) {
  return z.strictObject({
    player: playerSchema,
    eventType: z.literal(eventType),
    eventGroup: z.literal(eventGroup),
  });
}

const interceptionDraft = simpleDraft("interception", "defense");
export const interceptionEventSchema = withBase(interceptionDraft);
export type InterceptionEvent = z.infer<typeof interceptionEventSchema>;

const sevenMeterConcededDraft = simpleDraft("sevenMeterConceded", "defense");
export const sevenMeterConcededEventSchema = withBase(sevenMeterConcededDraft);
export type SevenMeterConcededEvent = z.infer<
  typeof sevenMeterConcededEventSchema
>;

const oneOnOneLostDraft = simpleDraft("oneOnOneLost", "defense");
export const oneOnOneLostEventSchema = withBase(oneOnOneLostDraft);
export type OneOnOneLostEvent = z.infer<typeof oneOnOneLostEventSchema>;

const blockedShotDraft = simpleDraft("blockedShot", "defense");
export const blockedShotEventSchema = withBase(blockedShotDraft);
export type BlockedShotEvent = z.infer<typeof blockedShotEventSchema>;

const offensiveFoulDraft = simpleDraft("offensiveFoul", "defense");
export const offensiveFoulEventSchema = withBase(offensiveFoulDraft);
export type OffensiveFoulEvent = z.infer<typeof offensiveFoulEventSchema>;

const provoked7meterDraft = simpleDraft("provoked7meter", "attack");
export const provoked7meterEventSchema = withBase(provoked7meterDraft);
export type Provoked7meterEvent = z.infer<typeof provoked7meterEventSchema>;

const provoked2minDraft = simpleDraft("provoked2min", "attack");
export const provoked2minEventSchema = withBase(provoked2minDraft);
export type Provoked2minEvent = z.infer<typeof provoked2minEventSchema>;

const travellingDraft = simpleDraft("travelling", "attack");
export const travellingEventSchema = withBase(travellingDraft);
export type TravellingEvent = z.infer<typeof travellingEventSchema>;

const dribbleFaultDraft = simpleDraft("dribbleFault", "attack");
export const dribbleFaultEventSchema = withBase(dribbleFaultDraft);
export type DribbleFaultEvent = z.infer<typeof dribbleFaultEventSchema>;

const forcingDraft = simpleDraft("forcing", "attack");
export const forcingEventSchema = withBase(forcingDraft);
export type ForcingEvent = z.infer<typeof forcingEventSchema>;

const lostBallDraft = simpleDraft("lostBall", "attack");
export const lostBallEventSchema = withBase(lostBallDraft);
export type LostBallEvent = z.infer<typeof lostBallEventSchema>;

const redCardDraft = simpleDraft("redCard", "sanction");
export const redCardEventSchema = withBase(redCardDraft);
export type RedCardEvent = z.infer<typeof redCardEventSchema>;

const yellowCardDraft = simpleDraft("yellowCard", "sanction");
export const yellowCardEventSchema = withBase(yellowCardDraft);
export type YellowCardEvent = z.infer<typeof yellowCardEventSchema>;

const twoMinuteSuspensionDraft = z.strictObject({
  player: playerSchema,
  eventType: z.literal("twoMinuteSuspension"),
  eventGroup: z.literal("sanction"),
  event: z.object({
    servedBy: playerSchema,
    servedById: clientIdSchema.optional(),
  }),
});
export const twoMinuteSuspensionEventSchema = withBase(
  twoMinuteSuspensionDraft,
);
export type TwoMinuteSuspensionEvent = z.infer<
  typeof twoMinuteSuspensionEventSchema
>;

const twoMinuteSuspensionEndedDraft = z.strictObject({
  player: playerSchema,
  eventType: z.literal("twoMinuteSuspensionEnded"),
  eventGroup: z.literal("sanction"),
  event: z.object({
    suspensionId: clientIdSchema,
  }),
});
export const twoMinuteSuspensionEndedEventSchema = withBase(
  twoMinuteSuspensionEndedDraft,
);
export type TwoMinuteSuspensionEndedEvent = z.infer<
  typeof twoMinuteSuspensionEndedEventSchema
>;

const shotDraft = z.strictObject({
  player: playerSchema,
  eventType: z.literal("shot"),
  eventGroup: z.literal("attack"),
  event: shotSchema,
});
export const shotEventSchema = withBase(shotDraft);
export type ShotEvent = z.infer<typeof shotEventSchema>;

const substitutionDraft = z.strictObject({
  player: playerSchema,
  eventType: z.literal("substitution"),
  eventGroup: z.literal("substitution"),
  event: z.object({
    playerIn: playerSchema,
    playerInId: clientIdSchema.optional(),
  }),
});
export const substitutionEventSchema = withBase(substitutionDraft);
export type SubstitutionEvent = z.infer<typeof substitutionEventSchema>;

const startingPlayerDraft = simpleDraft("startingPlayer", "substitution");
export const startingPlayerEventSchema = withBase(startingPlayerDraft);
export type StartingPlayerEvent = z.infer<typeof startingPlayerEventSchema>;

// Starting players are set during lineup selection, outside live event entry.
export const playerEventDraftSchema = z.discriminatedUnion("eventType", [
  // attack events
  shotDraft,
  provoked7meterDraft,
  provoked2minDraft,
  travellingDraft,
  dribbleFaultDraft,
  forcingDraft,
  lostBallDraft,
  // defense events
  interceptionDraft,
  sevenMeterConcededDraft,
  oneOnOneLostDraft,
  blockedShotDraft,
  offensiveFoulDraft,
  // sanction events
  redCardDraft,
  yellowCardDraft,
  twoMinuteSuspensionDraft,
  twoMinuteSuspensionEndedDraft,
  // substitution events
  substitutionDraft,
]);

export type PlayerEventDraft = z.infer<typeof playerEventDraftSchema>;

export const playerEventSchema = z.discriminatedUnion("eventType", [
  // attack events
  shotEventSchema,
  provoked7meterEventSchema,
  provoked2minEventSchema,
  travellingEventSchema,
  dribbleFaultEventSchema,
  forcingEventSchema,
  lostBallEventSchema,
  // defense events
  interceptionEventSchema,
  sevenMeterConcededEventSchema,
  oneOnOneLostEventSchema,
  blockedShotEventSchema,
  offensiveFoulEventSchema,
  // sanction events
  redCardEventSchema,
  yellowCardEventSchema,
  twoMinuteSuspensionEventSchema,
  twoMinuteSuspensionEndedEventSchema,
  // substitution events
  substitutionEventSchema,
  startingPlayerEventSchema,
]);

export type PlayerEvent = z.infer<typeof playerEventSchema>;

export const eventTypeSchema = z.enum(
  playerEventSchema.options.map((option) => option.shape.eventType.value),
);
export type EventType = z.infer<typeof eventTypeSchema>;

export const eventGroupSchema = z.enum(
  playerEventSchema.options.map((option) => option.shape.eventGroup.value),
);
export type EventGroup = z.infer<typeof eventGroupSchema>;

function withBase<T extends z.core.$ZodShape>(
  schema: z.ZodObject<T, z.core.$strict>,
) {
  return basePlayerEventSchema.extend(schema.shape);
}

export const teamSchema = z.object({
  id: clientIdSchema,
  name: z.string(),
});
export type Team = z.infer<typeof teamSchema>;

export const teamPlayerSchema = z.object({
  id: clientIdSchema,
  teamId: clientIdSchema,
  name: z.string(),
  number: playerSchema,
});
export type TeamPlayer = z.infer<typeof teamPlayerSchema>;

export const quickSubPairSchema = z.object({
  id: clientIdSchema,
  teamId: clientIdSchema,
  playerNumberA: z.number(),
  playerNumberB: z.number(),
  playerAId: clientIdSchema.optional(),
  playerBId: clientIdSchema.optional(),
});
export type QuickSubPair = z.infer<typeof quickSubPairSchema>;

export const gamePlayerSchema = z.object({
  id: clientIdSchema,
  gameId: clientIdSchema,
  name: z.string(),
  number: playerSchema,
});
export type GamePlayer = z.infer<typeof gamePlayerSchema>;

export const gameSchema = z.object({
  id: clientIdSchema,
  homeTeamId: clientIdSchema,
  createdAt: z.iso.datetime(),
});
export type Game = z.infer<typeof gameSchema>;

export const matchPhaseSchema = z.enum([
  "notStarted",
  "firstHalf",
  "halftime",
  "secondHalf",
]);
export type MatchPhase = z.infer<typeof matchPhaseSchema>;

/** Play time of the current half. Only the server changes it. */
export const matchClockSchema = z.object({
  phase: matchPhaseSchema,
  /** Play time before the current run. */
  accumulatedMs: z.int().nonnegative(),
  /** Server time when the current run began, or null while stopped. */
  runningSinceMs: z.int().nullable(),
  /** Increases with every change, so clients can discard older responses. */
  version: z.int().nonnegative(),
});
export type MatchClock = z.infer<typeof matchClockSchema>;

// Pause and resume name their half so a stale screen can't act on the next one.
export const matchClockCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("startFirstHalf") }),
  z.object({ type: z.literal("startHalftime") }),
  z.object({ type: z.literal("startSecondHalf") }),
  z.object({ type: z.literal("pause"), half: matchHalfSchema }),
  z.object({ type: z.literal("resume"), half: matchHalfSchema }),
]);
export type MatchClockCommand = z.infer<typeof matchClockCommandSchema>;

export const activeGameSchema = z.object({
  id: z.literal(1),
  gameId: clientIdSchema,
  homeTeamId: clientIdSchema,
  clock: matchClockSchema,
});
export type ActiveGame = z.infer<typeof activeGameSchema>;

export const activeGameStateSchema = z.object({
  serverNowMs: z.number(),
  activeGame: activeGameSchema.nullable(),
});
export type ActiveGameState = z.infer<typeof activeGameStateSchema>;

export const matchClockCommandResultSchema = activeGameStateSchema.extend({
  /** False when the command no longer matched the clock and changed nothing. */
  applied: z.boolean(),
});
export type MatchClockCommandResult = z.infer<
  typeof matchClockCommandResultSchema
>;

export const startGameBodySchema = z.object({
  id: clientIdSchema,
  homeTeamId: clientIdSchema,
  createdAt: z.iso.datetime(),
});
export type StartGameBody = z.infer<typeof startGameBodySchema>;

export const startGameResultSchema = z.object({
  game: gameSchema,
  activeGame: activeGameSchema,
});
export type StartGameResult = z.infer<typeof startGameResultSchema>;
