import z from "zod";

export const clientIdSchema = z.uuidv4().brand<"ClientId">();
export type ClientId = z.infer<typeof clientIdSchema>;

export const matchHalfSchema = z.enum(["firstHalf", "secondHalf"]);
export type MatchHalf = z.infer<typeof matchHalfSchema>;

export const shotOutcomeSchema = z.enum([
  "goal",
  "saved",
  "missed",
  "blocked",
  "post",
]);
export type ShotOutcome = z.infer<typeof shotOutcomeSchema>;

export const shotSituationSchema = z.enum([
  "openPlay",
  "fastBreak",
  "sevenMeter",
  "freeThrow",
  "throwIn",
  "emptyNet",
]);
export type ShotSituation = z.infer<typeof shotSituationSchema>;

/** Situations where a court shot zone does not apply. */
export const ZONE_LESS_SHOT_SITUATIONS: ReadonlySet<ShotSituation> = new Set([
  "sevenMeter",
  "freeThrow",
  "throwIn",
  "emptyNet",
]);

export const shotZoneSchema = z.enum([
  "9m",
  "6m",
  "penetration",
  "leftWing",
  "rightWing",
  "pivot",
  "unknown",
]);
export type ShotZone = z.infer<typeof shotZoneSchema>;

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

export function isShotOnTarget(outcome: ShotOutcome): boolean {
  return outcome === "goal" || outcome === "saved";
}

export function shotSituationHasZone(situation: ShotSituation | null): boolean {
  return situation === null || !ZONE_LESS_SHOT_SITUATIONS.has(situation);
}

export const shotSchema = z
  .object({
    outcome: shotOutcomeSchema,
    situation: shotSituationSchema.nullable().default(null),
    zone: shotZoneSchema.nullable().default(null),
    aim: shotAimSchema.nullable().default(null),
  })
  .refine(({ outcome, aim }) => aim === null || isShotOnTarget(outcome), {
    error: "Aim may only be recorded for on-target shots (goal or saved)",
    path: ["aim"],
  })
  .refine(
    ({ situation, zone }) => zone === null || shotSituationHasZone(situation),
    {
      error: "Court zone does not apply to set-piece or empty-net shots",
      path: ["zone"],
    },
  );

export type Shot = z.infer<typeof shotSchema>;

export const eventTeamSchema = z.enum(["us", "opponent"]);
export type EventTeam = z.infer<typeof eventTeamSchema>;

export const eventGroupSchema = z.enum([
  "attack",
  "defense",
  "sanction",
  "substitution",
]);
export type EventGroup = z.infer<typeof eventGroupSchema>;

// Older rosters may contain negative numbers. Keep them readable, and require
// nonnegative numbers only when a player is created.
export const playerSchema = z.int();
export const newPlayerNumberSchema = playerSchema.nonnegative();
export type Player = z.infer<typeof playerSchema>;

export const baseGameEventSchema = z.object({
  id: clientIdSchema,
  sequence: z.int().positive().nullable().default(null),
  gameId: clientIdSchema,
  elapsedSeconds: z.int().nonnegative(),
  half: matchHalfSchema,
});
export type BaseGameEvent = z.infer<typeof baseGameEventSchema>;

export type EventStamp = Pick<
  BaseGameEvent,
  "gameId" | "half" | "elapsedSeconds"
>;

export const basePlayerEventSchema = baseGameEventSchema.extend({
  team: z.literal("us").default("us"),
  playerId: clientIdSchema,
});
export type BasePlayerEvent = z.infer<typeof basePlayerEventSchema>;

function simpleVoiceDraft<T extends string>(eventType: T) {
  return z.strictObject({
    player: playerSchema,
    eventType: z.literal(eventType),
  });
}

function simplePlayerEvent<T extends string>(eventType: T) {
  return basePlayerEventSchema.extend({
    eventType: z.literal(eventType),
  });
}

// Defense events
const interceptionDraft = simpleVoiceDraft("interception");
export const interceptionEventSchema = simplePlayerEvent("interception");
export type InterceptionEvent = z.infer<typeof interceptionEventSchema>;

const sevenMeterConcededDraft = simpleVoiceDraft("sevenMeterConceded");
export const sevenMeterConcededEventSchema =
  simplePlayerEvent("sevenMeterConceded");
export type SevenMeterConcededEvent = z.infer<
  typeof sevenMeterConcededEventSchema
>;

const oneOnOneLostDraft = simpleVoiceDraft("oneOnOneLost");
export const oneOnOneLostEventSchema = simplePlayerEvent("oneOnOneLost");
export type OneOnOneLostEvent = z.infer<typeof oneOnOneLostEventSchema>;

const blockedShotDraft = simpleVoiceDraft("blockedShot");
export const blockedShotEventSchema = simplePlayerEvent("blockedShot");
export type BlockedShotEvent = z.infer<typeof blockedShotEventSchema>;

const offensiveFoulDrawnDraft = simpleVoiceDraft("offensiveFoulDrawn");
export const offensiveFoulDrawnEventSchema =
  simplePlayerEvent("offensiveFoulDrawn");
export type OffensiveFoulDrawnEvent = z.infer<
  typeof offensiveFoulDrawnEventSchema
>;

// Attack events
const provoked7meterDraft = simpleVoiceDraft("provoked7meter");
export const provoked7meterEventSchema = simplePlayerEvent("provoked7meter");
export type Provoked7meterEvent = z.infer<typeof provoked7meterEventSchema>;

const provoked2minDraft = simpleVoiceDraft("provoked2min");
export const provoked2minEventSchema = simplePlayerEvent("provoked2min");
export type Provoked2minEvent = z.infer<typeof provoked2minEventSchema>;

const travellingDraft = simpleVoiceDraft("travelling");
export const travellingEventSchema = simplePlayerEvent("travelling");
export type TravellingEvent = z.infer<typeof travellingEventSchema>;

const dribbleFaultDraft = simpleVoiceDraft("dribbleFault");
export const dribbleFaultEventSchema = simplePlayerEvent("dribbleFault");
export type DribbleFaultEvent = z.infer<typeof dribbleFaultEventSchema>;

const offensiveFoulDraft = simpleVoiceDraft("offensiveFoul");
export const offensiveFoulEventSchema = simplePlayerEvent("offensiveFoul");
export type OffensiveFoulEvent = z.infer<typeof offensiveFoulEventSchema>;

const lostBallDraft = simpleVoiceDraft("lostBall");
export const lostBallEventSchema = simplePlayerEvent("lostBall");
export type LostBallEvent = z.infer<typeof lostBallEventSchema>;

const shotDraft = z.strictObject({
  player: playerSchema,
  eventType: z.literal("shot"),
  event: shotSchema,
});
export const shotEventSchema = basePlayerEventSchema.extend({
  eventType: z.literal("shot"),
  event: shotSchema,
});
export type ShotEvent = z.infer<typeof shotEventSchema>;

// Sanction events
const redCardDraft = simpleVoiceDraft("redCard");
export const redCardEventSchema = simplePlayerEvent("redCard");
export type RedCardEvent = z.infer<typeof redCardEventSchema>;

const yellowCardDraft = simpleVoiceDraft("yellowCard");
export const yellowCardEventSchema = simplePlayerEvent("yellowCard");
export type YellowCardEvent = z.infer<typeof yellowCardEventSchema>;

const twoMinuteSuspensionDraft = z.strictObject({
  player: playerSchema,
  eventType: z.literal("twoMinuteSuspension"),
  event: z.object({
    servedBy: playerSchema,
  }),
});
export const twoMinuteSuspensionEventSchema = basePlayerEventSchema.extend({
  eventType: z.literal("twoMinuteSuspension"),
  event: z.object({
    servedById: clientIdSchema,
  }),
});
export type TwoMinuteSuspensionEvent = z.infer<
  typeof twoMinuteSuspensionEventSchema
>;

const twoMinuteSuspensionEndedDraft = z.strictObject({
  player: playerSchema,
  eventType: z.literal("twoMinuteSuspensionEnded"),
  event: z.object({
    suspensionId: clientIdSchema,
  }),
});
export const twoMinuteSuspensionEndedEventSchema = basePlayerEventSchema.extend(
  {
    eventType: z.literal("twoMinuteSuspensionEnded"),
    event: z.object({
      suspensionId: clientIdSchema,
    }),
  },
);
export type TwoMinuteSuspensionEndedEvent = z.infer<
  typeof twoMinuteSuspensionEndedEventSchema
>;

// Substitution events
const substitutionDraft = z.strictObject({
  player: playerSchema,
  eventType: z.literal("substitution"),
  event: z.object({
    playerIn: playerSchema,
  }),
});
export const substitutionEventSchema = basePlayerEventSchema.extend({
  eventType: z.literal("substitution"),
  event: z.object({
    playerInId: clientIdSchema,
  }),
});
export type SubstitutionEvent = z.infer<typeof substitutionEventSchema>;

// Score / team-level events (stored in the same unified game_events timeline)
export const opponentGoalEventSchema = baseGameEventSchema.extend({
  eventType: z.literal("opponentGoal"),
  team: z.literal("opponent"),
  scoreDelta: z.literal(1),
});
export type OpponentGoalEvent = z.infer<typeof opponentGoalEventSchema>;

export const scoreAdjustmentEventSchema = baseGameEventSchema.extend({
  eventType: z.literal("scoreAdjustment"),
  team: eventTeamSchema,
  scoreDelta: z.literal([1, -1]),
  note: z.string().trim().max(160).nullable().default(null),
});
export type ScoreAdjustmentEvent = z.infer<typeof scoreAdjustmentEventSchema>;

export const playerEventDraftSchema = z.discriminatedUnion("eventType", [
  // attack
  shotDraft,
  provoked7meterDraft,
  provoked2minDraft,
  travellingDraft,
  dribbleFaultDraft,
  offensiveFoulDraft,
  lostBallDraft,
  // defense
  interceptionDraft,
  sevenMeterConcededDraft,
  oneOnOneLostDraft,
  blockedShotDraft,
  offensiveFoulDrawnDraft,
  // sanction
  redCardDraft,
  yellowCardDraft,
  twoMinuteSuspensionDraft,
  twoMinuteSuspensionEndedDraft,
  // substitution
  substitutionDraft,
]);
export type PlayerEventDraft = z.infer<typeof playerEventDraftSchema>;

export const playerEventSchema = z.discriminatedUnion("eventType", [
  // attack
  shotEventSchema,
  provoked7meterEventSchema,
  provoked2minEventSchema,
  travellingEventSchema,
  dribbleFaultEventSchema,
  offensiveFoulEventSchema,
  lostBallEventSchema,
  // defense
  interceptionEventSchema,
  sevenMeterConcededEventSchema,
  oneOnOneLostEventSchema,
  blockedShotEventSchema,
  offensiveFoulDrawnEventSchema,
  // sanction
  redCardEventSchema,
  yellowCardEventSchema,
  twoMinuteSuspensionEventSchema,
  twoMinuteSuspensionEndedEventSchema,
  // substitution
  substitutionEventSchema,
]);
export type PlayerEvent = z.infer<typeof playerEventSchema>;

export const gameEventSchema = z.discriminatedUnion("eventType", [
  ...playerEventSchema.options,
  opponentGoalEventSchema,
  scoreAdjustmentEventSchema,
]);
export type GameEvent = z.infer<typeof gameEventSchema>;

export function isPlayerGameEvent(event: GameEvent): event is PlayerEvent {
  return (
    event.eventType !== "opponentGoal" && event.eventType !== "scoreAdjustment"
  );
}

export const playerEventTypeSchema = z.enum(
  playerEventSchema.options.map((option) => option.shape.eventType.value),
);
export type PlayerEventType = z.infer<typeof playerEventTypeSchema>;
export type EventType = PlayerEventType;

export const gameEventTypeSchema = z.enum(
  gameEventSchema.options.map((option) => option.shape.eventType.value),
);
export type GameEventType = z.infer<typeof gameEventTypeSchema>;

const EVENT_GROUP_BY_TYPE: Record<PlayerEventType, EventGroup> = {
  shot: "attack",
  provoked7meter: "attack",
  provoked2min: "attack",
  travelling: "attack",
  dribbleFault: "attack",
  offensiveFoul: "attack",
  lostBall: "attack",
  interception: "defense",
  sevenMeterConceded: "defense",
  oneOnOneLost: "defense",
  blockedShot: "defense",
  offensiveFoulDrawn: "defense",
  redCard: "sanction",
  yellowCard: "sanction",
  twoMinuteSuspension: "sanction",
  twoMinuteSuspensionEnded: "sanction",
  substitution: "substitution",
};

export function eventGroupFor(eventType: PlayerEventType): EventGroup {
  return EVENT_GROUP_BY_TYPE[eventType];
}

export const patchPlayerEventBodySchema = z.union([
  z.strictObject({
    eventType: z.literal("shot"),
    playerId: clientIdSchema,
    event: shotSchema,
  }),
  z
    .strictObject({
      eventType: z.literal("substitution"),
      playerId: clientIdSchema,
      event: z.object({ playerInId: clientIdSchema }),
    })
    .refine((value) => value.playerId !== value.event.playerInId, {
      error: "Substitution players must be different",
      path: ["event", "playerInId"],
    }),
  z.strictObject({
    eventType: z.literal("twoMinuteSuspension"),
    playerId: clientIdSchema,
    event: z.object({ servedById: clientIdSchema }),
  }),
  z.strictObject({
    eventType: z.enum([
      "provoked7meter",
      "provoked2min",
      "travelling",
      "dribbleFault",
      "offensiveFoul",
      "lostBall",
      "interception",
      "sevenMeterConceded",
      "oneOnOneLost",
      "blockedShot",
      "offensiveFoulDrawn",
      "redCard",
      "yellowCard",
    ]),
    playerId: clientIdSchema,
  }),
]);
export type PatchPlayerEventBody = z.infer<typeof patchPlayerEventBodySchema>;

export const gameLineupSchema = z.object({
  gameId: clientIdSchema,
  half: matchHalfSchema,
  playerIds: z.array(clientIdSchema),
});
export type GameLineup = z.infer<typeof gameLineupSchema>;

export const putGameLineupBodySchema = z.object({
  playerIds: z.array(clientIdSchema),
});
export type PutGameLineupBody = z.infer<typeof putGameLineupBodySchema>;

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
  isGoalkeeper: z.boolean().default(false),
});
export type TeamPlayer = z.infer<typeof teamPlayerSchema>;

export const quickSubPairSchema = z.object({
  id: clientIdSchema,
  teamId: clientIdSchema,
  playerAId: clientIdSchema,
  playerBId: clientIdSchema,
});
export type QuickSubPair = z.infer<typeof quickSubPairSchema>;

export const gamePlayerSchema = z.object({
  id: clientIdSchema,
  gameId: clientIdSchema,
  name: z.string(),
  number: playerSchema,
  isGoalkeeper: z.boolean().default(false),
});
export type GamePlayer = z.infer<typeof gamePlayerSchema>;

const matchFields = {
  opponentName: z.string().trim().min(1).max(80).optional(),
  isHome: z.boolean().optional(),
  halfDurationMinutes: z.int().min(1).max(99).optional(),
  matchMode: z.enum(["match", "practice"]).optional(),
};

export const scoreCommandSchema = z
  .object({
    id: clientIdSchema,
    half: matchHalfSchema,
    eventType: z.enum(["opponentGoal", "scoreAdjustment"]),
    team: eventTeamSchema,
    scoreDelta: z.literal([1, -1]),
    note: z.string().trim().max(160).optional(),
  })
  .refine(
    (e) =>
      e.eventType === "scoreAdjustment" ||
      (e.team === "opponent" && e.scoreDelta === 1),
  );
export type ScoreCommand = z.infer<typeof scoreCommandSchema>;

export const gameSchema = z.object({
  ...matchFields,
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
  /** Final play time of the first half once ended, used to carry suspensions across halves. */
  firstHalfDurationMs: z.int().nonnegative().nullable(),
  /** Increases with every change, so clients can discard older responses. */
  version: z.int().nonnegative(),
});
export type MatchClock = z.infer<typeof matchClockSchema>;

// Pause and resume name their half so a stale screen can't act on the next one.
export const matchClockCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("startFirstHalf") }),
  z.object({ type: z.literal("startHalftime") }),
  z.object({ type: z.literal("returnToFirstHalf") }),
  z.object({ type: z.literal("startSecondHalf") }),
  z.object({
    type: z.literal("adjust"),
    phase: z.enum(["firstHalf", "secondHalf", "halftime"]),
    seconds: z.int().min(0).max(5999),
    version: z.int().nonnegative(),
  }),
  z.object({ type: z.literal("pause"), half: matchHalfSchema }),
  z.object({ type: z.literal("resume"), half: matchHalfSchema }),
]);
export type MatchClockCommand = z.infer<typeof matchClockCommandSchema>;

export const activeGameSchema = z.object({
  id: z.literal(1),
  gameId: clientIdSchema,
  homeTeamId: clientIdSchema,
  clock: matchClockSchema,
  ...matchFields,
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

export const startGameBodySchema = gameSchema.extend({
  squadIds: z.array(clientIdSchema).min(1).optional(),
});
export type StartGameBody = z.infer<typeof startGameBodySchema>;

export const startGameResultSchema = z.object({
  game: gameSchema,
  activeGame: activeGameSchema,
});
export type StartGameResult = z.infer<typeof startGameResultSchema>;
