// https://mermaid.ai/live/edit#pako:eNqNVP2PmjAY_le6_rQlnlHxC3JnwpQ5cwaIkiW3w5AOKhKxNaXe5oz_-1oQgfNjxw-0ffs8z_vR9j1AnwYYajDhiONRhEKGNg9vLZcA8QURwz6PKAHO18yS_aMgxuDhYQAEi_GIhDO6kwPQwNzRZ06GIpRjwKJwxQFdppzMLr9xTH-hGAx1c2hMAWeIJJF0lBQQIR1iDuqpsyWjG4DIHqRxZiBMgtSHS7J1unUR0uOjv6KRjweDM6qyX05D5xz5a5HFa8jobguengBKTYv_c0d4iUmCK-Qgs32APUckK3SZnpyMi1KGVbSU2Eb-WtjsGO0xE3x7Mnz25qKwzsQyPeOHYTqe82IbVYk83JsKI-ObYc6NikBV4lStShorynMB3XF0MZT4LnnFb5hwZ7_FaX4CvbipeTWqq6KUrzC7LJKM5ZoQin-jfZLDq7slvOTbNLuWuXt7qr8Ys3uJXMotIxIlKxxcalTjvub2XTij83vMj_m75Xi2NZ_Is76QKeC3dIp3W8iNJjNjmOmV39U9-vs3dg9bCmVMUWwxk8pRXvyi3YiaWsRJG8DiY5KlKpd0PlV0KkoV59fOaWzpU8-aeaaVTnP6GSY5aW_KbxT4vBSOkxPCkBfkC6zBkEUB1Djb4RrcYLZBcgkPUs2F4gZssAs1MQ0QW7vQJUfB2SLyk9JNThMNIVxBbYniRKx226Do1WcrE-0QsyHdEQ61TioBtQP8A7Vmp1lvKKrSb6lKu9NrKDW4F9Zuu95tdtWe0u911Y7SbB1r8G_qtFHv95S2Kja77Y7aaKm94z-Wdw0U

import { assign, fromPromise, setup } from "xstate";
import type {
  ClientId,
  EventGroup,
  EventType,
  MatchHalf,
  PlayerEvent,
  ShotDirectionFields,
  ShotPosition,
} from "./datamodel";
import type { DeepPartial } from "./utils";

interface Context {
  playerEvent: DeepPartial<PlayerEvent>;
  quickGoal: boolean;
  entryMode: "group" | "quickGoal" | "manualSub" | "playerShortcut";
}

export type Event =
  | { type: "COMMIT"; playerEvent: PlayerEvent }
  | {
      type: "START";
      eventGroup: EventGroup;
      ellapsed_seconds: number;
      game_id: ClientId;
      id: ClientId;
      half: MatchHalf;
    }
  | {
      type: "START_QUICK_GOAL";
      ellapsed_seconds: number;
      game_id: ClientId;
      id: ClientId;
      half: MatchHalf;
    }
  | {
      type: "START_WITH_PLAYER";
      eventGroup: EventGroup;
      eventType?: EventType;
      playerId: ClientId;
      ellapsed_seconds: number;
      game_id: ClientId;
      id: ClientId;
      half: MatchHalf;
    }
  //
  | { type: "PICK_ATTACK_EVENT_TYPE"; eventType: EventType }
  | { type: "PICK_DEFENSE_EVENT_TYPE"; eventType: EventType }
  | { type: "PICK_SANCTION_EVENT_TYPE"; eventType: EventType }
  //
  | { type: "PICK_PLAYER"; playerId: ClientId }
  | { type: "PICK_SUSPENSION_SERVER"; playerId: ClientId }
  | {
      type: "PICK_SUSPENSION_TO_END";
      playerId: ClientId;
      suspensionId: ClientId;
    }
  | { type: "PICK_SHOT_DIRECTION"; pick: ShotDirectionFields }
  | { type: "PICK_GOAL_OR_NO_GOAL"; goal: boolean }
  | { type: "PICK_SHOT_POSITION"; position: ShotPosition | null }
  | { type: "BACK" }
  | { type: "RETRY" }
  | { type: "CANCEL" };

const SIMPLE_ATTACK_EVENTS = new Set<EventType>([
  "provoked7meter",
  "provoked2min",
  "travelling",
  "dribbleFault",
  "forcing",
  "lostBall",
]);
const SIMPLE_DEFENSE_EVENTS = new Set<EventType>([
  "interception",
  "sevenMeterConceded",
  "oneOnOneLost",
  "blockedShot",
  "offensiveFoul",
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
    value === "pickingShotDirection" ||
    value === "pickingSuspensionToEnd"
  ) {
    return true;
  }
  if (value === "pickingShotPosition" || value === "pickingSuspensionServer") {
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
            playerEvent: event.playerEvent,
            quickGoal: false,
            entryMode: "group" as const,
          })),
        },
        START: {
          target: "startingRouting",
          actions: assign(({ context, event }) => {
            return {
              playerEvent: {
                ...context.playerEvent,
                eventGroup: event.eventGroup,
                ellapsed_seconds: event.ellapsed_seconds,
                game_id: event.game_id,
                id: event.id,
                half: event.half,
              },
              quickGoal: false,
              entryMode:
                event.eventGroup === "substitution"
                  ? ("manualSub" as const)
                  : ("group" as const),
            };
          }),
        },
        START_QUICK_GOAL: {
          target: "pickingPlayer",
          actions: assign(({ event }) => ({
            playerEvent: {
              eventGroup: "attack" as const,
              eventType: "shot" as const,
              ellapsed_seconds: event.ellapsed_seconds,
              game_id: event.game_id,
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
            playerEvent: {
              eventGroup: event.eventGroup,
              ...(event.eventType ? { eventType: event.eventType } : {}),
              playerId: event.playerId,
              ellapsed_seconds: event.ellapsed_seconds,
              game_id: event.game_id,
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
          guard: ({ context }) => context.playerEvent.eventGroup === "attack",
        },
        {
          target: "startingDefense",
          guard: ({ context }) => context.playerEvent.eventGroup === "defense",
        },
        {
          target: "startingSanction",
          guard: ({ context }) => context.playerEvent.eventGroup === "sanction",
        },
        {
          target: "pickingPlayer",
          guard: ({ context }) =>
            context.playerEvent.eventGroup === "substitution",
          actions: assign(({ context }) => {
            return {
              playerEvent: {
                ...context.playerEvent,
                eventType: "substitution",
              },
            };
          }),
        },
      ],
    },
    startingWithPlayerRouting: {
      always: [
        {
          target: "pickingShotPosition",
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
          guard: ({ context }) => context.playerEvent.eventGroup === "attack",
        },
        {
          target: "startingDefense",
          guard: ({ context }) => context.playerEvent.eventGroup === "defense",
        },
        {
          target: "startingSanction",
          guard: ({ context }) => context.playerEvent.eventGroup === "sanction",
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
            actions: assign(({ context, event }) => {
              return {
                playerEvent: {
                  ...context.playerEvent,
                  eventType: event.eventType,
                },
              };
            }),
          },
          {
            target: "pickingSuspensionToEnd",
            guard: ({ event }) =>
              event.eventType === "twoMinuteSuspensionEnded",
            actions: assign(({ context, event }) => {
              return {
                playerEvent: {
                  ...context.playerEvent,
                  eventType: event.eventType,
                },
              };
            }),
          },
        ],
      },
    },
    startingAttack: {
      on: {
        PICK_ATTACK_EVENT_TYPE: [
          {
            target: "pickingShotPosition",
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
            actions: assign(({ context, event }) => {
              return {
                playerEvent: {
                  ...context.playerEvent,
                  eventType: event.eventType,
                },
              };
            }),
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
            actions: assign(({ context, event }) => {
              return {
                playerEvent: {
                  ...context.playerEvent,
                  eventType: event.eventType,
                },
              };
            }),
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
            actions: assign(({ context, event }) => {
              return {
                playerEvent: {
                  ...context.playerEvent,
                  eventType: event.eventType,
                },
              };
            }),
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
              context.entryMode === "group" &&
              context.playerEvent.eventGroup === "attack",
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
              context.entryMode === "group" &&
              context.playerEvent.eventGroup === "defense",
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
              context.playerEvent.eventGroup === "sanction",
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
                  goal: true,
                  direction: "OnTarget" as const,
                  position: null,
                },
              },
            })),
          },
          {
            target: "pickingSuspensionServer",
            guard: ({ context }) =>
              context.playerEvent.eventType === "twoMinuteSuspension",
            actions: assign(({ context, event }) => {
              return {
                playerEvent: {
                  ...context.playerEvent,
                  playerId: event.playerId,
                },
              };
            }),
          },
          {
            target: "finished",
            guard: ({ context }) =>
              isSimpleEventType(context.playerEvent.eventType),
            actions: assign(({ context, event }) => {
              return {
                playerEvent: {
                  ...context.playerEvent,
                  playerId: event.playerId,
                },
              };
            }),
          },
          {
            target: "pickingShotPosition",
            guard: ({ context }) => context.playerEvent.eventType === "shot",
            actions: assign(({ context, event }) => {
              return {
                playerEvent: {
                  ...context.playerEvent,
                  playerId: event.playerId,
                },
              };
            }),
          },
          {
            target: "pickingSubstitutionPlayerIn",
            guard: ({ context }) =>
              context.playerEvent.eventType === "substitution",
            actions: assign(({ context, event }) => {
              return {
                playerEvent: {
                  ...context.playerEvent,
                  playerId: event.playerId,
                },
              };
            }),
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
          actions: assign(({ context, event }) => {
            return {
              playerEvent: {
                ...context.playerEvent,
                event: {
                  servedById: event.playerId,
                },
              },
            };
          }),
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
          actions: assign(({ context, event }) => {
            return {
              playerEvent: {
                ...context.playerEvent,
                playerId: event.playerId,
                event: {
                  suspensionId: event.suspensionId,
                },
              },
            };
          }),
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
          actions: assign(({ context, event }) => {
            return {
              playerEvent: {
                ...context.playerEvent,
                event: {
                  playerInId: event.playerId,
                },
              },
            };
          }),
        },
      },
    },
    pickingShotPosition: {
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
        PICK_SHOT_POSITION: {
          target: "pickingShotDirection",
          actions: assign(({ context, event }) => {
            if (context.playerEvent.eventType !== "shot") {
              console.error(
                "Invalid event type in pickingShotPosition state:",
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
                  position: event.position,
                },
              },
            };
          }),
        },
      },
    },
    pickingShotDirection: {
      on: {
        BACK: {
          target: "pickingShotPosition",
          actions: assign(({ context }) => {
            if (context.playerEvent.eventType !== "shot") {
              return context;
            }
            const nextEvent = { ...context.playerEvent.event };
            delete nextEvent.direction;
            delete nextEvent.aim;
            delete nextEvent.goal;
            return {
              ...context,
              playerEvent: {
                ...context.playerEvent,
                event: nextEvent,
              },
            };
          }),
        },
        PICK_SHOT_DIRECTION: {
          target: "pickingShotDirectionRouting",
          actions: assign(({ context, event }) => {
            if (context.playerEvent.eventType !== "shot") {
              console.error(
                "Invalid event type in pickingShotDirection state:",
                context.playerEvent.eventType,
              );
              return context;
            }
            const { pick } = event;
            return {
              ...context,
              playerEvent: {
                ...context.playerEvent,
                event: {
                  ...context.playerEvent.event,
                  direction: pick.direction,
                  aim: pick.aim,
                },
              },
            };
          }),
        },
      },
    },
    pickingShotDirectionRouting: {
      always: [
        {
          target: "pickingGoalOrNoGoal",
          guard: ({ context }) =>
            context.playerEvent.eventType === "shot" &&
            context.playerEvent.event?.direction === "OnTarget",
        },
        {
          target: "finished",
          actions: assign(({ context }) => {
            if (context.playerEvent.eventType !== "shot") {
              console.error(
                "Invalid event type in pickingShotDirectionRouting state:",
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
                  goal: false,
                },
              },
            };
          }),
        },
      ],
    },
    pickingGoalOrNoGoal: {
      on: {
        BACK: {
          target: "pickingShotDirection",
          actions: assign(({ context }) => {
            if (context.playerEvent.eventType !== "shot") {
              return context;
            }
            const nextEvent = { ...context.playerEvent.event };
            delete nextEvent.goal;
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
                  goal: event.goal,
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
