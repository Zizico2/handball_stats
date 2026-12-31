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
  position: shotPosition.nullable(),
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
  playerId: clientIdSchema,
  game_id: clientIdSchema,
  ellapsed_seconds: z.number(),
  half: matchHalfSchema,
});
export type EventStamp = Pick<
  BasePlayerEvent,
  "game_id" | "half" | "ellapsed_seconds"
>;
export type BasePlayerEvent = z.infer<typeof basePlayerEventSchema>;

function simpleVoiceDraft<T extends string, G extends string>(
  eventType: T,
  eventGroup: G,
) {
  return z.strictObject({
    player: playerSchema,
    eventType: z.literal(eventType),
    eventGroup: z.literal(eventGroup),
  });
}

function simpleEvent<T extends string, G extends string>(
  eventType: T,
  eventGroup: G,
) {
  return basePlayerEventSchema.extend({
    eventType: z.literal(eventType),
    eventGroup: z.literal(eventGroup),
  });
}

const interceptionDraft = simpleVoiceDraft("interception", "defense");
export const interceptionEventSchema = simpleEvent("interception", "defense");
export type InterceptionEvent = z.infer<typeof interceptionEventSchema>;

const sevenMeterConcededDraft = simpleVoiceDraft(
  "sevenMeterConceded",
  "defense",
);
export const sevenMeterConcededEventSchema = simpleEvent(
  "sevenMeterConceded",
  "defense",
);
export type SevenMeterConcededEvent = z.infer<
  typeof sevenMeterConcededEventSchema
>;

const oneOnOneLostDraft = simpleVoiceDraft("oneOnOneLost", "defense");
export const oneOnOneLostEventSchema = simpleEvent("oneOnOneLost", "defense");
export type OneOnOneLostEvent = z.infer<typeof oneOnOneLostEventSchema>;

const blockedShotDraft = simpleVoiceDraft("blockedShot", "defense");
export const blockedShotEventSchema = simpleEvent("blockedShot", "defense");
export type BlockedShotEvent = z.infer<typeof blockedShotEventSchema>;

const offensiveFoulDraft = simpleVoiceDraft("offensiveFoul", "defense");
export const offensiveFoulEventSchema = simpleEvent("offensiveFoul", "defense");
export type OffensiveFoulEvent = z.infer<typeof offensiveFoulEventSchema>;

const provoked7meterDraft = simpleVoiceDraft("provoked7meter", "attack");
export const provoked7meterEventSchema = simpleEvent(
  "provoked7meter",
  "attack",
);
export type Provoked7meterEvent = z.infer<typeof provoked7meterEventSchema>;

const provoked2minDraft = simpleVoiceDraft("provoked2min", "attack");
export const provoked2minEventSchema = simpleEvent("provoked2min", "attack");
export type Provoked2minEvent = z.infer<typeof provoked2minEventSchema>;

const travellingDraft = simpleVoiceDraft("travelling", "attack");
export const travellingEventSchema = simpleEvent("travelling", "attack");
export type TravellingEvent = z.infer<typeof travellingEventSchema>;

const dribbleFaultDraft = simpleVoiceDraft("dribbleFault", "attack");
export const dribbleFaultEventSchema = simpleEvent("dribbleFault", "attack");
export type DribbleFaultEvent = z.infer<typeof dribbleFaultEventSchema>;

const forcingDraft = simpleVoiceDraft("forcing", "attack");
export const forcingEventSchema = simpleEvent("forcing", "attack");
export type ForcingEvent = z.infer<typeof forcingEventSchema>;

const lostBallDraft = simpleVoiceDraft("lostBall", "attack");
export const lostBallEventSchema = simpleEvent("lostBall", "attack");
export type LostBallEvent = z.infer<typeof lostBallEventSchema>;

const redCardDraft = simpleVoiceDraft("redCard", "sanction");
export const redCardEventSchema = simpleEvent("redCard", "sanction");
export type RedCardEvent = z.infer<typeof redCardEventSchema>;

const yellowCardDraft = simpleVoiceDraft("yellowCard", "sanction");
export const yellowCardEventSchema = simpleEvent("yellowCard", "sanction");
export type YellowCardEvent = z.infer<typeof yellowCardEventSchema>;

const twoMinuteSuspensionDraft = z.strictObject({
  player: playerSchema,
  eventType: z.literal("twoMinuteSuspension"),
  eventGroup: z.literal("sanction"),
  event: z.object({
    servedBy: playerSchema,
  }),
});
export const twoMinuteSuspensionEventSchema = basePlayerEventSchema.extend({
  eventType: z.literal("twoMinuteSuspension"),
  eventGroup: z.literal("sanction"),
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
  eventGroup: z.literal("sanction"),
  event: z.object({
    suspensionId: clientIdSchema,
  }),
});
export const twoMinuteSuspensionEndedEventSchema = basePlayerEventSchema.extend(
  {
    eventType: z.literal("twoMinuteSuspensionEnded"),
    eventGroup: z.literal("sanction"),
    event: z.object({
      suspensionId: clientIdSchema,
    }),
  },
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
export const shotEventSchema = basePlayerEventSchema.extend({
  eventType: z.literal("shot"),
  eventGroup: z.literal("attack"),
  event: shotSchema,
});
export type ShotEvent = z.infer<typeof shotEventSchema>;

const substitutionDraft = z.strictObject({
  player: playerSchema,
  eventType: z.literal("substitution"),
  eventGroup: z.literal("substitution"),
  event: z.object({
    playerIn: playerSchema,
  }),
});
export const substitutionEventSchema = basePlayerEventSchema.extend({
  eventType: z.literal("substitution"),
  eventGroup: z.literal("substitution"),
  event: z.object({
    playerInId: clientIdSchema,
  }),
});
export type SubstitutionEvent = z.infer<typeof substitutionEventSchema>;

export const startingPlayerEventSchema = simpleEvent(
  "startingPlayer",
  "substitution",
);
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
      "forcing",
      "lostBall",
      "interception",
      "sevenMeterConceded",
      "oneOnOneLost",
      "blockedShot",
      "offensiveFoul",
      "redCard",
      "yellowCard",
    ]),
    playerId: clientIdSchema,
  }),
]);
export type PatchPlayerEventBody = z.infer<typeof patchPlayerEventBodySchema>;

export const eventTypeSchema = z.enum(
  playerEventSchema.options.map((option) => option.shape.eventType.value),
);
export type EventType = z.infer<typeof eventTypeSchema>;

export const eventGroupSchema = z.enum(
  playerEventSchema.options.map((option) => option.shape.eventGroup.value),
);
export type EventGroup = z.infer<typeof eventGroupSchema>;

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
  playerAId: clientIdSchema,
  playerBId: clientIdSchema,
});
export type QuickSubPair = z.infer<typeof quickSubPairSchema>;

export const gamePlayerSchema = z.object({
  id: clientIdSchema,
  gameId: clientIdSchema,
  name: z.string(),
  number: playerSchema,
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
    team: z.enum(["us", "opponent"]),
    scoreDelta: z.literal([1, -1]),
    note: z.string().trim().max(160).optional(),
  })
  .refine(
    (e) =>
      e.eventType === "scoreAdjustment" ||
      (e.team === "opponent" && e.scoreDelta === 1),
  );
export type ScoreCommand = z.infer<typeof scoreCommandSchema>;
export type MatchEvent = ScoreCommand & { ellapsed_seconds: number };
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
  matchEvents: z
    .array(
      scoreCommandSchema.safeExtend({
        ellapsed_seconds: z.int().nonnegative(),
      }),
    )
    .optional(),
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
