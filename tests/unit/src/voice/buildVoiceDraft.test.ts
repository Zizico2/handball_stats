import { describe, expect, test } from "vitest";
import {
  clientIdSchema,
  playerEventDraftSchema,
  playerEventSchema,
} from "@/datamodel";
import {
  transcriptMatchSchema,
  type VoiceExtraction,
  type VoiceMatchContext,
  validateDraftAgainstMatch,
  voiceDraftFromExtraction,
  voiceExtractionSchema,
  voiceMatchContextSchema,
} from "@/voice/buildVoiceDraft";

const id = clientIdSchema.parse("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
const otherId = clientIdSchema.parse("cccccccc-cccc-4ccc-8ccc-cccccccccccc");
const playerId = clientIdSchema.parse("dddddddd-dddd-4ddd-8ddd-dddddddddddd");
const suspension = { id, offender: 7, servedBy: 12 };
const context: VoiceMatchContext = {
  players: [
    { number: 7, name: "Alex" },
    { number: 12, name: "Blake" },
  ],
  activePlayerNumbers: [7],
  activeSuspensions: [suspension],
};
const neutral: VoiceExtraction = {
  understood: true,
  reason: "",
  eventType: null,
  player: 7,
  playerIn: null,
  servedBy: null,
  goal: null,
  position: null,
  direction: null,
  aim: null,
  notes: [],
};
function match(fields: Partial<VoiceExtraction>, ctx = context) {
  return voiceDraftFromExtraction({ ...neutral, ...fields }, ctx);
}
function shot(fields: Partial<VoiceExtraction>) {
  return match({ eventType: "shot", ...fields });
}

test("drafts exclude lineup and persistence fields while stored events retain them", () => {
  const draft = {
    eventType: "startingPlayer",
    eventGroup: "substitution",
    player: 7,
  };
  const metadata = {
    id,
    game_id: otherId,
    half: "firstHalf",
    ellapsed_seconds: 0,
  };
  expect(
    voiceExtractionSchema.safeParse({ ...neutral, eventType: "startingPlayer" })
      .success,
  ).toBe(false);
  expect(playerEventDraftSchema.safeParse(draft).success).toBe(false);
  expect(
    playerEventSchema.parse({
      eventType: "startingPlayer",
      eventGroup: "substitution",
      playerId,
      ...metadata,
    }).sequence,
  ).toBeNull();
  const live = { eventType: "lostBall", eventGroup: "attack", player: 7 };
  expect(
    playerEventDraftSchema.safeParse({ ...live, ...metadata }).success,
  ).toBe(false);
  const storedLive = {
    eventType: "lostBall",
    eventGroup: "attack",
    playerId,
  };
  expect(playerEventSchema.parse({ ...storedLive, ...metadata })).toMatchObject(
    storedLive,
  );
});

test("rejects malformed, fractional, unclear and unknown player inputs", () => {
  expect(() => voiceDraftFromExtraction({}, context)).toThrow();
  expect(() => match({ player: 7.5, eventType: "lostBall" })).toThrow();
  expect(
    voiceExtractionSchema.safeParse({ ...neutral, suspensionId: id }).success,
  ).toBe(false);
  expect(match({ understood: false, reason: " No event " })).toEqual({
    ok: false,
    reason: "No event",
  });
  expect(match({ player: 99, eventType: "lostBall" })).toEqual({
    ok: false,
    reason: "Player #99 is not on the roster",
  });
});

for (const [eventType, eventGroup] of [
  ["provoked7meter", "attack"],
  ["provoked2min", "attack"],
  ["travelling", "attack"],
  ["dribbleFault", "attack"],
  ["forcing", "attack"],
  ["lostBall", "attack"],
  ["interception", "defense"],
  ["sevenMeterConceded", "defense"],
  ["oneOnOneLost", "defense"],
  ["blockedShot", "defense"],
  ["offensiveFoul", "defense"],
  ["redCard", "sanction"],
  ["yellowCard", "sanction"],
] as const) {
  test(`builds ${eventType} in ${eventGroup} without a payload`, () => {
    const result = match({ eventType });
    expect(result.ok && result.draft).not.toHaveProperty("event");
    expect(result.ok && result.draft).toMatchObject({
      eventType,
      eventGroup,
      player: 7,
    });
  });
}

describe("shots", () => {
  test("a goal implies on target and retains aim", () => {
    expect(shot({ goal: true, position: "leftWing", aim: "TopLeft" })).toEqual({
      ok: true,
      draft: {
        eventType: "shot",
        eventGroup: "attack",
        player: 7,
        event: {
          goal: true,
          position: "leftWing",
          direction: "OnTarget",
          aim: "TopLeft",
        },
      },
      notes: [],
    });
  });
  for (const direction of [
    "OnTarget",
    "Blocked",
    "OffTarget",
    "Post",
  ] as const) {
    test(`${direction} alone never credits a goal`, () => {
      expect(shot({ direction })).toMatchObject({
        ok: true,
        draft: { event: { goal: false, direction, position: "other" } },
        notes: ["Position was not said"],
      });
    });
    if (direction !== "OnTarget")
      test(`rejects a ${direction} goal`, () => {
        expect(shot({ direction, goal: true })).toEqual({
          ok: false,
          reason: "A goal must be on target",
        });
      });
  }
  test("requires an outcome", () => {
    expect(shot({ goal: false })).toEqual({
      ok: false,
      reason:
        "Say whether the shot was scored, saved, missed, blocked or hit the post",
    });
  });
  test("prioritizes court, position and discarded aim warnings over matcher notes", () => {
    const result = shot({
      direction: "Blocked",
      aim: "TopLeft",
      player: 12,
      notes: ["a", "b", "c", "d"],
    });
    expect(result.ok && result.draft).toEqual({
      eventType: "shot",
      eventGroup: "attack",
      player: 12,
      event: { direction: "Blocked", goal: false, position: "other" },
    });
    expect(result.ok && result.notes).toEqual([
      "#12 is not currently on court",
      "Position was not said",
      "Aim ignored for a shot that was not on target",
      "a",
    ]);
  });
  test("trims, deduplicates and limits matcher notes", () => {
    expect(
      shot({
        goal: true,
        position: "pivot",
        notes: ["", " a ", "a", "x".repeat(200), "b", "c", "d"],
      }),
    ).toMatchObject({ notes: ["a", "x".repeat(160), "b", "c"] });
  });
});

describe("substitutions", () => {
  const fields = { eventType: "substitution", playerIn: 12 } as const;
  const draft = {
    eventGroup: "substitution",
    eventType: "substitution",
    player: 7,
    event: { playerIn: 12 },
  } as const;
  const wrongLineup = {
    ok: false as const,
    reason:
      "The outgoing player must be on court and the incoming player on the bench",
  };
  test("preserves direction and rechecks the lineup at confirmation", () => {
    expect(match(fields, { ...context, activeSuspensions: [] })).toEqual({
      ok: true,
      draft,
      notes: [],
    });
    expect(validateDraftAgainstMatch(draft, context)).toBeNull();
    expect(
      validateDraftAgainstMatch(draft, {
        ...context,
        activePlayerNumbers: [12],
      }),
    ).toEqual(wrongLineup);
  });
  test("distinguishes an unknown lineup from an empty court", () => {
    expect(match(fields, { players: context.players }).ok).toBe(true);
    expect(match(fields, { ...context, activePlayerNumbers: [] })).toEqual(
      wrongLineup,
    );
  });
  test("checks both participants", () => {
    expect(match({ ...fields, playerIn: null })).toEqual({
      ok: false,
      reason: "Which player came on?",
    });
    expect(match({ ...fields, playerIn: 7 })).toEqual({
      ok: false,
      reason: "Say who comes in for whom",
    });
    expect(match({ ...fields, playerIn: 99 })).toEqual({
      ok: false,
      reason: "Player #99 is not on the roster",
    });
    expect(match({ ...fields, player: 12, playerIn: 7 })).toEqual(wrongLineup);
    expect(match(fields, { ...context, activePlayerNumbers: [7, 12] })).toEqual(
      wrongLineup,
    );
  });
});

describe("suspensions", () => {
  const start = { eventType: "twoMinuteSuspension" } as const;
  const end = { eventType: "twoMinuteSuspensionEnded" } as const;
  test("defaults to the offender and checks an explicit server", () => {
    expect(match(start)).toMatchObject({
      ok: true,
      draft: { event: { servedBy: 7 } },
    });
    expect(
      match(
        { ...start, servedBy: 12 },
        { ...context, activePlayerNumbers: [7, 12] },
      ),
    ).toMatchObject({
      ok: true,
      draft: { event: { servedBy: 12 } },
    });
    expect(match({ ...start, servedBy: 99 })).toEqual({
      ok: false,
      reason: "Server #99 is not on the roster",
    });
  });
  test("requires an on-court server, including when a bench offender omits one", () => {
    const invalid = {
      ok: false,
      reason: "Name an on-court player to serve the suspension",
    } as const;
    expect(match({ ...start, player: 12 })).toEqual(invalid);
    expect(match({ ...start, servedBy: 12 })).toEqual(invalid);
    expect(match(start, { ...context, activePlayerNumbers: [] })).toEqual(
      invalid,
    );
    expect(match(start, { players: context.players }).ok).toBe(true);
    const result = match({ ...start, player: 12, servedBy: 7 });
    expect(result).toMatchObject({
      ok: true,
      draft: { player: 12, event: { servedBy: 7 } },
    });
    if (result.ok)
      expect(
        validateDraftAgainstMatch(result.draft, {
          ...context,
          activePlayerNumbers: [12],
        }),
      ).toEqual(invalid);
  });

  test("resolves either participant to the offender and rechecks the suspension", () => {
    const draft = {
      ...end,
      eventGroup: "sanction",
      player: 7,
      event: { suspensionId: id },
    } as const;
    for (const player of [7, 12])
      expect(match({ ...end, player })).toEqual({
        ok: true,
        draft,
        notes: [],
      });
    expect(
      validateDraftAgainstMatch(draft, { ...context, activeSuspensions: [] }),
    ).toEqual({ ok: false, reason: "That suspension is no longer active" });
  });
  test("rejects absent and ambiguous suspensions", () => {
    expect(match(end, { ...context, activeSuspensions: [] })).toEqual({
      ok: false,
      reason: "No active suspension for #7",
    });
    expect(
      match(
        { ...end, player: 12 },
        {
          ...context,
          activeSuspensions: [
            suspension,
            { ...suspension, id: otherId, offender: 12 },
          ],
        },
      ),
    ).toEqual({
      ok: false,
      reason: "More than one active suspension involves #12",
    });
  });
});

test("the full shot draft retains the direction schema's aim restriction", () => {
  const draft = {
    eventType: "shot",
    eventGroup: "attack",
    player: 7,
    event: {
      direction: "Blocked",
      aim: "TopLeft",
      position: "pivot",
      goal: false,
    },
  };
  expect(playerEventDraftSchema.safeParse(draft).error?.issues).toMatchObject([
    {
      path: ["event", "aim"],
      message: "Aim may only be recorded for on-target shots",
    },
  ]);
});

test("match context keeps roster data, strips private fields and rejects ambiguous numbers", () => {
  const player = { number: 100, name: "a".repeat(81) };
  expect(
    voiceMatchContextSchema.parse({
      players: [{ ...player, teamId: id }],
      activeSuspensions: [{ ...suspension, extra: true }],
    }),
  ).toEqual({ players: [player], activeSuspensions: [suspension] });
  expect(
    voiceMatchContextSchema.safeParse({ players: [player, player] }).success,
  ).toBe(false);
});
test("match failures require a reason and successes require a complete draft", () => {
  expect(
    transcriptMatchSchema.safeParse({ ok: false, reason: " " }).success,
  ).toBe(false);
  expect(
    transcriptMatchSchema.safeParse({
      ok: true,
      notes: [],
      draft: {},
    }).success,
  ).toBe(false);
});
test("every direction, goal and aim combination has the same draft and stored semantics", () => {
  for (const direction of ["OnTarget", "Blocked", "OffTarget", "Post"])
    for (const goal of [true, false])
      for (const aim of [undefined, "TopLeft"]) {
        const draft = {
          player: 7,
          eventType: "shot",
          eventGroup: "attack",
          event: { goal, direction, aim, position: "pivot" },
        };
        const valid = direction === "OnTarget" || (!goal && !aim);
        expect(playerEventDraftSchema.safeParse(draft).success).toBe(valid);
        const { player: _player, ...storedDraft } = draft;
        expect(
          playerEventSchema.safeParse({
            ...storedDraft,
            playerId,
            id,
            game_id: otherId,
            half: "firstHalf",
            ellapsed_seconds: 1,
          }).success,
        ).toBe(valid);
      }
});
test("live and persisted event definitions stay in sync", () => {
  expect(playerEventSchema.options.map((s) => s.shape.eventType.value)).toEqual(
    [
      ...playerEventDraftSchema.options.map((s) => s.shape.eventType.value),
      "startingPlayer",
    ],
  );
});
test("rejects incompatible structured fields before constructing a draft", () => {
  for (const fields of [
    { eventType: "yellowCard", goal: false },
    { eventType: "substitution", playerIn: 12, servedBy: 7 },
    { eventType: "twoMinuteSuspension", position: "pivot" },
    { eventType: "shot", goal: true, playerIn: 12 },
    { eventType: "twoMinuteSuspensionEnded", servedBy: 12 },
  ] as const)
    expect(match(fields)).toEqual({
      ok: false,
      reason: "Say one event and only its participants",
    });
});
test("rejects inconsistent lineups and duplicate suspension identifiers", () => {
  for (const patch of [
    { activePlayerNumbers: [7, 7] },
    { activePlayerNumbers: [99] },
    { disqualifiedPlayerNumbers: [7, 7] },
    { activeSuspensions: [suspension, suspension] },
    { players: [{ number: 7.5, name: "Alex" }] },
  ])
    expect(
      voiceMatchContextSchema.safeParse({ ...context, ...patch }).success,
    ).toBe(false);
});

describe("disqualified players", () => {
  const disqualifiedContext: VoiceMatchContext = {
    players: [
      { number: 4, name: "Sam" },
      { number: 7, name: "Alex" },
      { number: 12, name: "Blake" },
    ],
    activePlayerNumbers: [7],
    disqualifiedPlayerNumbers: [4],
    activeSuspensions: [{ id, offender: 4, servedBy: 7 }],
  };

  test("blocks events involving a disqualified player as player, playerIn, or servedBy", () => {
    expect(
      match(
        { eventType: "shot", player: 4, goal: true, position: "9m+" },
        disqualifiedContext,
      ),
    ).toEqual({
      ok: false,
      reason: "Player #4 is disqualified with a red card",
    });

    expect(
      match(
        { eventType: "substitution", player: 7, playerIn: 4 },
        disqualifiedContext,
      ),
    ).toEqual({
      ok: false,
      reason: "Player #4 is disqualified with a red card",
    });

    expect(
      validateDraftAgainstMatch(
        {
          eventType: "twoMinuteSuspension",
          eventGroup: "sanction",
          player: 7,
          event: { servedBy: 4 },
        },
        disqualifiedContext,
      ),
    ).toEqual({
      ok: false,
      reason: "Player #4 is disqualified with a red card",
    });
  });

  test("allows ending an existing suspension for a player who was red-carded", () => {
    expect(
      match(
        { eventType: "twoMinuteSuspensionEnded", player: 4 },
        disqualifiedContext,
      ),
    ).toEqual({
      ok: true,
      draft: {
        eventType: "twoMinuteSuspensionEnded",
        eventGroup: "sanction",
        player: 4,
        event: { suspensionId: id },
      },
      notes: [],
    });
  });
});
