import { assign, fromPromise, setup } from "xstate";
import type {
  ClientId,
  EventGroup,
  EventType,
  MatchHalf,
  PlayerEvent,
  ShotAim,
  ShotOutcome,
  ShotSituation,
  ShotZone,
} from "./datamodel";
import { eventGroupFor } from "./datamodel";
import type { DeepPartial } from "./utils";

export type ShotTargetPick =
  | { onTarget: true; aim: ShotAim }
  | { onTarget: false; outcome: Exclude<ShotOutcome, "goal" | "saved"> };

export interface ShotOriginPick {
  situation: ShotSituation | null;
  zone: ShotZone | null;
}

interface Context {
  eventGroup: EventGroup | null;
  playerEvent: DeepPartial<PlayerEvent>;
  quickGoal: boolean;
  entryMode: "group" | "quickGoal" | "manualSub" | "playerShortcut";
}

export type Event =
  | { type: "COMMIT"; playerEvent: PlayerEvent }
  | {
      type: "START";
      eventGroup: EventGroup;
      elapsedSeconds: number;
      gameId: ClientId;
      id: ClientId;
      half: MatchHalf;
    }
  | {
      type: "START_QUICK_GOAL";
      elapsedSeconds: number;
      gameId: ClientId;
      id: ClientId;
      half: MatchHalf;
    }
  | {
      type: "START_WITH_PLAYER";
      eventGroup: EventGroup;
      eventType?: EventType;
      playerId: ClientId;
      elapsedSeconds: number;
      gameId: ClientId;
      id: ClientId;
      half: MatchHalf;
    }
  | { type: "PICK_ATTACK_EVENT_TYPE"; eventType: EventType }
  | { type: "PICK_DEFENSE_EVENT_TYPE"; eventType: EventType }
  | { type: "PICK_SANCTION_EVENT_TYPE"; eventType: EventType }
  | { type: "PICK_PLAYER"; playerId: ClientId }
  | { type: "PICK_SUSPENSION_SERVER"; playerId: ClientId }
  | {
      type: "PICK_SUSPENSION_TO_END";
      playerId: ClientId;
      suspensionId: ClientId;
    }
  | { type: "PICK_SHOT_ORIGIN"; origin: ShotOriginPick }
  | { type: "PICK_SHOT_TARGET"; pick: ShotTargetPick }
  | { type: "PICK_GOAL_OR_NO_GOAL"; goal: boolean }
  | { type: "BACK" }
  | { type: "RETRY" }
  | { type: "CANCEL" };

const SIMPLE_ATTACK_EVENTS = new Set<EventType>([
  "provoked7meter",
  "provoked2min",
  "travelling",
  "dribbleFault",
  "offensiveFoul",
  "lostBall",
]);
const SIMPLE_DEFENSE_EVENTS = new Set<EventType>([
  "interception",
  "sevenMeterConceded",
  "oneOnOneLost",
  "blockedShot",
  "offensiveFoulDrawn",
]);
const SIMPLE_SANCTION_EVENTS = new Set<EventType>(["redCard", "yellowCard"]);

function isSimpleEventType(eventType: EventType | undefined): boolean {
  return (
    eventType !== undefined &&
    (SIMPLE_ATTACK_EVENTS.has(eventType) ||
      SIMPLE_DEFENSE_EVENTS.has(eventType) ||
      SIMPLE_SANCTION_EVENTS.has(eventType))
  );
}

function clearStepFields(
  playerEvent: DeepPartial<PlayerEvent>,
  fields: ("eventType" | "playerId" | "event")[],
): DeepPartial<PlayerEvent> {
  const next = { ...playerEvent } as Record<string, unknown>;
  for (const field of fields) {
    delete next[field];
  }
  return next as DeepPartial<PlayerEvent>;
}

export function canGoBackInEventFlow(state: {
  value: unknown;
  context: Context;
}): boolean {
  const value = state.value;
  const { entryMode } = state.context;
  if (
    value === "pickingGoalOrNoGoal" ||
    value === "pickingShotTarget" ||
    value === "pickingSuspensionToEnd"
  ) {
    return true;
  }
  if (value === "pickingShotOrigin" || value === "pickingSuspensionServer") {
    return entryMode === "group";
  }
  if (value === "pickingSubstitutionPlayerIn") {
    return entryMode === "manualSub";
  }
  if (value === "pickingPlayer") {
    return entryMode === "group";
  }
  return false;
}

export const eventMachine = setup({
  types: {
    context: {
      eventGroup: null,
      playerEvent: {},
      quickGoal: false,
      entryMode: "group",
    } as Context,
    events: {} as Event,
  },
  actors: {
    persistEvent: fromPromise(
      async (_args: { input: DeepPartial<PlayerEvent> }) => {},
    ),
  },
  actions: {
    resetContext: assign(() => {
      return {
        eventGroup: null,
        playerEvent: {},
        quickGoal: false,
        entryMode: "group" as const,
      };
    }),
  },
}).createMachine({
  id: "eventFlow",
  initial: "idle",
  context: {
    eventGroup: null,
    playerEvent: {},
    quickGoal: false,
    entryMode: "group",
  },
  on: {
    CANCEL: {
      target: ".idle",
    },
  },
  states: {
    idle: {
      entry: "resetContext",
      on: {
        COMMIT: {
          target: "finished",
          actions: assign(({ event }) => ({
            eventGroup: eventGroupFor(event.playerEvent.eventType),
            playerEvent: event.playerEvent,
            quickGoal: false,
            entryMode: "group" as const,
          })),
        },
        START: {
          target: "startingRouting",
          actions: assign(({ context, event }) => ({
            eventGroup: event.eventGroup,
            playerEvent: {
              ...context.playerEvent,
              team: "us" as const,
              elapsedSeconds: event.elapsedSeconds,
              gameId: event.gameId,
              id: event.id,
              half: event.half,
            },
            quickGoal: false,
            entryMode:
              event.eventGroup === "substitution"
                ? ("manualSub" as const)
                : ("group" as const),
          })),
        },
        START_QUICK_GOAL: {
          target: "pickingPlayer",
          actions: assign(({ event }) => ({
            eventGroup: "attack" as const,
            playerEvent: {
              team: "us" as const,
              eventType: "shot" as const,
              elapsedSeconds: event.elapsedSeconds,
              gameId: event.gameId,
              id: event.id,
              half: event.half,
            },
            quickGoal: true,
            entryMode: "quickGoal" as const,
          })),
        },
        START_WITH_PLAYER: {
          target: "startingWithPlayerRouting",
          actions: assign(({ event }) => ({
            eventGroup: event.eventGroup,
            playerEvent: {
              team: "us" as const,
              ...(event.eventType ? { eventType: event.eventType } : {}),
              playerId: event.playerId,
              elapsedSeconds: event.elapsedSeconds,
              gameId: event.gameId,
              id: event.id,
              half: event.half,
            },
            quickGoal: false,
            entryMode: "playerShortcut" as const,
          })),
        },
      },
    },
    startingRouting: {
      always: [
        {
          target: "startingAttack",
          guard: ({ context }) => context.eventGroup === "attack",
        },
        {
          target: "startingDefense",
          guard: ({ context }) => context.eventGroup === "defense",
        },
        {
          target: "startingSanction",
          guard: ({ context }) => context.eventGroup === "sanction",
        },
        {
          target: "pickingPlayer",
          guard: ({ context }) => context.eventGroup === "substitution",
          actions: assign(({ context }) => ({
            playerEvent: {
              ...context.playerEvent,
              eventType: "substitution",
            },
          })),
        },
      ],
    },
    startingWithPlayerRouting: {
      always: [
        {
          target: "pickingShotOrigin",
          guard: ({ context }) => context.playerEvent.eventType === "shot",
        },
        {
          target: "pickingSubstitutionPlayerIn",
          guard: ({ context }) =>
            context.playerEvent.eventType === "substitution",
        },
        {
          target: "pickingSuspensionServer",
          guard: ({ context }) =>
            context.playerEvent.eventType === "twoMinuteSuspension",
        },
        {
          target: "finished",
          guard: ({ context }) =>
            isSimpleEventType(context.playerEvent.eventType),
        },
        {
          target: "startingAttack",
          guard: ({ context }) => context.eventGroup === "attack",
        },
        {
          target: "startingDefense",
          guard: ({ context }) => context.eventGroup === "defense",
        },
        {
          target: "startingSanction",
          guard: ({ context }) => context.eventGroup === "sanction",
        },
      ],
    },
    startingSanction: {
      on: {
        PICK_SANCTION_EVENT_TYPE: [
          {
            target: "pickingSuspensionServer",
            guard: ({ context, event }) =>
              event.eventType === "twoMinuteSuspension" &&
              context.playerEvent.playerId != null,
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                eventType: event.eventType,
              },
            })),
          },
          {
            target: "finished",
            guard: ({ context, event }) =>
              SIMPLE_SANCTION_EVENTS.has(event.eventType) &&
              context.playerEvent.playerId != null,
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                eventType: event.eventType,
              },
            })),
          },
          {
            target: "pickingPlayer",
            guard: ({ event }) =>
              event.eventType === "redCard" ||
              event.eventType === "yellowCard" ||
              event.eventType === "twoMinuteSuspension",
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                eventType: event.eventType,
              },
            })),
          },
          {
            target: "pickingSuspensionToEnd",
            guard: ({ event }) =>
              event.eventType === "twoMinuteSuspensionEnded",
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                eventType: event.eventType,
              },
            })),
          },
        ],
      },
    },
    startingAttack: {
      on: {
        PICK_ATTACK_EVENT_TYPE: [
          {
            target: "pickingShotOrigin",
            guard: ({ context, event }) =>
              event.eventType === "shot" &&
              context.playerEvent.playerId != null,
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                eventType: event.eventType,
              },
            })),
          },
          {
            target: "startingShot",
            guard: ({ event }) => event.eventType === "shot",
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                eventType: event.eventType,
              },
            })),
          },
          {
            target: "finished",
            guard: ({ context, event }) =>
              SIMPLE_ATTACK_EVENTS.has(event.eventType) &&
              context.playerEvent.playerId != null,
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                eventType: event.eventType,
              },
            })),
          },
          {
            target: "pickingPlayer",
            guard: ({ event }) => SIMPLE_ATTACK_EVENTS.has(event.eventType),
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                eventType: event.eventType,
              },
            })),
          },
        ],
      },
    },
    startingDefense: {
      on: {
        PICK_DEFENSE_EVENT_TYPE: [
          {
            target: "finished",
            guard: ({ context, event }) =>
              SIMPLE_DEFENSE_EVENTS.has(event.eventType) &&
              context.playerEvent.playerId != null,
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                eventType: event.eventType,
              },
            })),
          },
          {
            target: "pickingPlayer",
            guard: ({ event }) => SIMPLE_DEFENSE_EVENTS.has(event.eventType),
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                eventType: event.eventType,
              },
            })),
          },
        ],
      },
    },
    startingShot: {
      always: {
        target: "pickingPlayer",
      },
    },
    pickingPlayer: {
      on: {
        BACK: [
          {
            target: "startingAttack",
            guard: ({ context }) =>
              context.entryMode === "group" && context.eventGroup === "attack",
            actions: assign(({ context }) => ({
              playerEvent: clearStepFields(context.playerEvent, [
                "eventType",
                "playerId",
                "event",
              ]),
            })),
          },
          {
            target: "startingDefense",
            guard: ({ context }) =>
              context.entryMode === "group" && context.eventGroup === "defense",
            actions: assign(({ context }) => ({
              playerEvent: clearStepFields(context.playerEvent, [
                "eventType",
                "playerId",
                "event",
              ]),
            })),
          },
          {
            target: "startingSanction",
            guard: ({ context }) =>
              context.entryMode === "group" &&
              context.eventGroup === "sanction",
            actions: assign(({ context }) => ({
              playerEvent: clearStepFields(context.playerEvent, [
                "eventType",
                "playerId",
                "event",
              ]),
            })),
          },
        ],
        PICK_PLAYER: [
          {
            target: "finished",
            guard: ({ context }) =>
              context.quickGoal && context.playerEvent.eventType === "shot",
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                playerId: event.playerId,
                event: {
                  outcome: "goal" as const,
                  situation: null,
                  zone: null,
                  aim: null,
                },
              },
            })),
          },
          {
            target: "pickingSuspensionServer",
            guard: ({ context }) =>
              context.playerEvent.eventType === "twoMinuteSuspension",
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                playerId: event.playerId,
              },
            })),
          },
          {
            target: "finished",
            guard: ({ context }) =>
              isSimpleEventType(context.playerEvent.eventType),
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                playerId: event.playerId,
              },
            })),
          },
          {
            target: "pickingShotOrigin",
            guard: ({ context }) => context.playerEvent.eventType === "shot",
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                playerId: event.playerId,
              },
            })),
          },
          {
            target: "pickingSubstitutionPlayerIn",
            guard: ({ context }) =>
              context.playerEvent.eventType === "substitution",
            actions: assign(({ context, event }) => ({
              playerEvent: {
                ...context.playerEvent,
                playerId: event.playerId,
              },
            })),
          },
        ],
      },
    },
    pickingSuspensionServer: {
      on: {
        BACK: {
          target: "pickingPlayer",
          guard: ({ context }) => context.entryMode === "group",
          actions: assign(({ context }) => ({
            playerEvent: clearStepFields(context.playerEvent, [
              "playerId",
              "event",
            ]),
          })),
        },
        PICK_SUSPENSION_SERVER: {
          target: "finished",
          actions: assign(({ context, event }) => ({
            playerEvent: {
              ...context.playerEvent,
              event: {
                servedById: event.playerId,
              },
            },
          })),
        },
      },
    },
    pickingSuspensionToEnd: {
      on: {
        BACK: {
          target: "startingSanction",
          actions: assign(({ context }) => ({
            playerEvent: clearStepFields(context.playerEvent, [
              "eventType",
              "playerId",
              "event",
            ]),
          })),
        },
        PICK_SUSPENSION_TO_END: {
          target: "finished",
          actions: assign(({ context, event }) => ({
            playerEvent: {
              ...context.playerEvent,
              playerId: event.playerId,
              event: {
                suspensionId: event.suspensionId,
              },
            },
          })),
        },
      },
    },
    pickingSubstitutionPlayerIn: {
      on: {
        BACK: {
          target: "pickingPlayer",
          guard: ({ context }) => context.entryMode === "manualSub",
          actions: assign(({ context }) => ({
            playerEvent: clearStepFields(context.playerEvent, [
              "playerId",
              "event",
            ]),
          })),
        },
        PICK_PLAYER: {
          target: "finished",
          actions: assign(({ context, event }) => ({
            playerEvent: {
              ...context.playerEvent,
              event: {
                playerInId: event.playerId,
              },
            },
          })),
        },
      },
    },
    pickingShotOrigin: {
      on: {
        BACK: {
          target: "pickingPlayer",
          guard: ({ context }) => context.entryMode === "group",
          actions: assign(({ context }) => ({
            playerEvent: clearStepFields(context.playerEvent, [
              "playerId",
              "event",
            ]),
          })),
        },
        PICK_SHOT_ORIGIN: {
          target: "pickingShotTarget",
          actions: assign(({ context, event }) => {
            if (context.playerEvent.eventType !== "shot") {
              console.error(
                "Invalid event type in pickingShotOrigin state:",
                context.playerEvent.eventType,
              );
              return context;
            }
            return {
              ...context,
              playerEvent: {
                ...context.playerEvent,
                event: {
                  ...context.playerEvent.event,
                  situation: event.origin.situation,
                  zone: event.origin.zone,
                },
              },
            };
          }),
        },
      },
    },
    pickingShotTarget: {
      on: {
        BACK: {
          target: "pickingShotOrigin",
          actions: assign(({ context }) => {
            if (context.playerEvent.eventType !== "shot") {
              return context;
            }
            const nextEvent = { ...context.playerEvent.event };
            delete nextEvent.outcome;
            delete nextEvent.aim;
            return {
              ...context,
              playerEvent: {
                ...context.playerEvent,
                event: nextEvent,
              },
            };
          }),
        },
        PICK_SHOT_TARGET: [
          {
            target: "pickingGoalOrNoGoal",
            guard: ({ event }) => event.pick.onTarget,
            actions: assign(({ context, event }) => {
              if (
                context.playerEvent.eventType !== "shot" ||
                !event.pick.onTarget
              ) {
                return context;
              }
              return {
                ...context,
                playerEvent: {
                  ...context.playerEvent,
                  event: {
                    ...context.playerEvent.event,
                    aim: event.pick.aim,
                  },
                },
              };
            }),
          },
          {
            target: "finished",
            actions: assign(({ context, event }) => {
              if (
                context.playerEvent.eventType !== "shot" ||
                event.pick.onTarget
              ) {
                return context;
              }
              return {
                ...context,
                playerEvent: {
                  ...context.playerEvent,
                  event: {
                    ...context.playerEvent.event,
                    outcome: event.pick.outcome,
                    aim: null,
                  },
                },
              };
            }),
          },
        ],
      },
    },
    pickingGoalOrNoGoal: {
      on: {
        BACK: {
          target: "pickingShotTarget",
          actions: assign(({ context }) => {
            if (context.playerEvent.eventType !== "shot") {
              return context;
            }
            const nextEvent = { ...context.playerEvent.event };
            delete nextEvent.outcome;
            delete nextEvent.aim;
            return {
              ...context,
              playerEvent: {
                ...context.playerEvent,
                event: nextEvent,
              },
            };
          }),
        },
        PICK_GOAL_OR_NO_GOAL: {
          target: "finished",
          actions: assign(({ context, event }) => {
            if (context.playerEvent.eventType !== "shot") {
              console.error(
                "Invalid event type in pickingGoalOrNoGoal state:",
                context.playerEvent.eventType,
              );
              return context;
            }
            return {
              playerEvent: {
                ...context.playerEvent,
                event: {
                  ...context.playerEvent.event,
                  outcome: event.goal ? ("goal" as const) : ("saved" as const),
                },
              },
            };
          }),
        },
      },
    },
    finished: {
      invoke: {
        src: "persistEvent",
        input: ({ context }) => context.playerEvent,
        onDone: {
          target: "idle",
        },
        onError: {
          target: "persistFailed",
        },
      },
    },
    persistFailed: {
      on: {
        RETRY: {
          target: "finished",
        },
      },
    },
  },
});
