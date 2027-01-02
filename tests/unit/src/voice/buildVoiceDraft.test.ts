import { describe, expect, test } from "vitest";
import {
  clientIdSchema,
  eventGroupFor,
  isShotOnTarget,
  playerEventDraftSchema,
  playerEventSchema,
  shotOutcomeSchema,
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
  outcome: null,
  situation: null,
  zone: null,
  aim: null,
  notes: [],
};
function match(fields: Partial<VoiceExtraction>, ctx = context) {
  return voiceDraftFromExtraction({ ...neutral, ...fields }, ctx);
}
function shot(fields: Partial<VoiceExtraction>) {
  return match({ eventType: "shot", ...fields });
}

test("drafts exclude persistence fields while stored events retain them", () => {
  const metadata = {
    id,
    gameId: otherId,
    half: "firstHalf" as const,
    elapsedSeconds: 0,
  };
  const live = { eventType: "lostBall", player: 7 };
  expect(
    playerEventDraftSchema.safeParse({ ...live, ...metadata }).success,
  ).toBe(false);
  const storedLive = {
    eventType: "lostBall" as const,
    playerId,
  };
  const parsed = playerEventSchema.parse({ ...storedLive, ...metadata });
  expect(parsed).toMatchObject(storedLive);
  expect(parsed.sequence).toBeNull();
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
  ["offensiveFoul", "attack"],
  ["lostBall", "attack"],
  ["interception", "defense"],
  ["sevenMeterConceded", "defense"],
  ["oneOnOneLost", "defense"],
  ["blockedShot", "defense"],
  ["offensiveFoulDrawn", "defense"],
  ["redCard", "sanction"],
  ["yellowCard", "sanction"],
] as const) {
  test(`builds ${eventType} in ${eventGroup} without a payload`, () => {
    const result = match({ eventType });
    expect(result.ok && result.draft).not.toHaveProperty("event");
    expect(result.ok && result.draft).toMatchObject({
      eventType,
      player: 7,
    });
    expect(eventGroupFor(eventType)).toBe(eventGroup);
  });
}

describe("shots", () => {
  test("a goal with a court zone sets openPlay and retains aim", () => {
    expect(shot({ outcome: "goal", zone: "leftWing", aim: "TopLeft" })).toEqual(
      {
        ok: true,
        draft: {
          eventType: "shot",
          player: 7,
          event: {
            outcome: "goal",
            situation: "openPlay",
            zone: "leftWing",
            aim: "TopLeft",
          },
        },
        notes: [],
      },
    );
  });

  for (const outcome of ["saved", "blocked", "missed", "post"] as const) {
    test(`${outcome} without origin saves null origin with warning`, () => {
      expect(shot({ outcome })).toMatchObject({
        ok: true,
        draft: {
          event: { outcome, situation: null, zone: null, aim: null },
        },
        notes: ["Shot origin was not said"],
      });
    });
  }

  test("requires an outcome", () => {
    expect(shot({})).toEqual({
      ok: false,
      reason:
        "Say whether the shot was scored, saved, missed, blocked or hit the post",
    });
  });

  test("prioritizes court, origin and discarded aim warnings over matcher notes", () => {
    const result = shot({
      outcome: "blocked",
      aim: "TopLeft",
      player: 12,
      notes: ["a", "b", "c", "d"],
    });
    expect(result.ok && result.draft).toEqual({
      eventType: "shot",
      player: 12,
      event: { outcome: "blocked", situation: null, zone: null, aim: null },
    });
    expect(result.ok && result.notes).toEqual([
      "#12 is not currently on court",
      "Shot origin was not said",
      "Aim ignored for a shot that was not on target",
      "a",
    ]);
  });

  test("trims, deduplicates and limits matcher notes", () => {
    expect(
      shot({
        outcome: "goal",
        zone: "pivot",
        notes: ["", " a ", "a", "x".repeat(200), "b", "c", "d"],
      }),
    ).toMatchObject({ notes: ["a", "x".repeat(160), "b", "c"] });
  });
});

describe("substitutions", () => {
  const fields = { eventType: "substitution", playerIn: 12 } as const;
  const draft = {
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

test("the full shot draft retains aim and zone restrictions", () => {
  const blockedWithAim = {
    eventType: "shot",
    player: 7,
    event: {
      outcome: "blocked",
      situation: "openPlay",
      zone: "pivot",
      aim: "TopLeft",
    },
  };
  expect(
    playerEventDraftSchema.safeParse(blockedWithAim).error?.issues,
  ).toMatchObject([
    {
      path: ["event", "aim"],
      message: "Aim may only be recorded for on-target shots (goal or saved)",
    },
  ]);

  const sevenMeterWithZone = {
    eventType: "shot",
    player: 7,
    event: {
      outcome: "goal",
      situation: "sevenMeter",
      zone: "9m",
      aim: null,
    },
  };
  expect(
    playerEventDraftSchema.safeParse(sevenMeterWithZone).error?.issues,
  ).toMatchObject([
    {
      path: ["event", "zone"],
      message: "Court zone does not apply to set-piece or empty-net shots",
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
test("every outcome and aim combination has the same draft and stored semantics", () => {
  for (const outcome of shotOutcomeSchema.options)
    for (const aim of [null, "TopLeft"] as const) {
      const draft = {
        player: 7,
        eventType: "shot" as const,
        event: {
          outcome,
          situation: "openPlay" as const,
          zone: "pivot" as const,
          aim,
        },
      };
      const valid = isShotOnTarget(outcome) || aim === null;
      expect(playerEventDraftSchema.safeParse(draft).success).toBe(valid);
      const { player: _player, ...storedDraft } = draft;
      expect(
        playerEventSchema.safeParse({
          ...storedDraft,
          playerId,
          id,
          gameId: otherId,
          half: "firstHalf",
          elapsedSeconds: 1,
        }).success,
      ).toBe(valid);
    }
});
test("live and persisted player event definitions stay in sync", () => {
  expect(playerEventSchema.options.map((s) => s.shape.eventType.value)).toEqual(
    playerEventDraftSchema.options.map((s) => s.shape.eventType.value),
  );
});
test("rejects incompatible structured fields before constructing a draft", () => {
  for (const fields of [
    { eventType: "yellowCard", outcome: "missed" },
    { eventType: "substitution", playerIn: 12, servedBy: 7 },
    { eventType: "twoMinuteSuspension", zone: "pivot" },
    { eventType: "shot", outcome: "goal", playerIn: 12 },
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
        { eventType: "shot", player: 4, outcome: "goal", zone: "9m" },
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
        player: 4,
        event: { suspensionId: id },
      },
      notes: [],
    });
  });
});
