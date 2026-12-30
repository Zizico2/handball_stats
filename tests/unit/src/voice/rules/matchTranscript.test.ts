import { describe, expect, test } from "vitest";
import { clientIdSchema, type PlayerEventDraft } from "@/datamodel";
import type { VoiceMatchContext } from "@/voice/buildVoiceDraft";
import { matcherCases } from "@/voice/matcherCases";
import { matchTranscript } from "@/voice/rules/matchTranscript";
import { normalize } from "@/voice/rules/normalize";

const players = [
  { number: 7, name: "Ana" },
  { number: 9, name: "Bea" },
  { number: 12, name: "Chris" },
];
function match(transcript: string, overrides: Partial<VoiceMatchContext> = {}) {
  return matchTranscript(transcript, { players, ...overrides });
}

describe("shared semantic cases", () => {
  for (const { transcript, context, expected } of matcherCases) {
    test(transcript, () => {
      const result = matchTranscript(transcript, context);
      expect(result.ok ? result.draft : null).toEqual(expected);
    });
  }
});

describe("event vocabulary", () => {
  const phrases = {
    interception: ["interception", "steal", "interceção", "intercepção"],
    travelling: ["travelling", "traveling", "steps", "passos"],
    offensiveFoul: ["offensive foul", "falta ofensiva"],
    blockedShot: [
      "blocked shot",
      "blocked the shot",
      "blocked a shot",
      "block",
      "bloqueou o remate",
      "bloqueio",
    ],
    sevenMeterConceded: [
      "7 meter conceded",
      "penalty conceded",
      "conceded 7m",
      "conceded penalty",
      "7m sofrido",
    ],
    oneOnOneLost: [
      "one on one lost",
      "lost one on one",
      "um contra um perdido",
    ],
    provoked7meter: [
      "provoked 7 meter",
      "provoked 7",
      "earned 7m",
      "earned penalty",
      "7m earned",
      "7m provocado",
    ],
    provoked2min: [
      "provoked two minutes",
      "provoked 2",
      "earned 2 min",
      "dois minutos provocados",
    ],
    dribbleFault: ["dribble fault", "double dribble", "drible duplo"],
    lostBall: ["lost ball", "turnover", "perda de bola"],
    forcing: ["forcing"],
    yellowCard: ["yellow card", "cartão amarelo"],
    redCard: ["red card", "cartão vermelho"],
    twoMinuteSuspension: [
      "suspension",
      "two minutes",
      "2 min",
      "2 minute suspension",
      "exclusão",
    ],
  } satisfies Record<
    Exclude<
      PlayerEventDraft["eventType"],
      "substitution" | "shot" | "twoMinuteSuspensionEnded"
    >,
    string[]
  >;
  for (const [eventType, aliases] of Object.entries(phrases)) {
    for (const alias of aliases)
      test(alias, () => {
        expect(match(`7 ${alias}`)).toMatchObject({
          ok: true,
          draft: { player: 7, eventType },
        });
      });
  }
  const id = clientIdSchema.parse("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
  for (const phrase of [
    "end suspension",
    "end two minutes",
    "end two minute suspension",
    "two minute suspension over",
    "two minute suspension ended",
    "suspension over",
    "suspension ended",
    "back on",
    "fim da exclusão",
  ]) {
    test(phrase, () => {
      expect(
        match(`${phrase} Chris`, {
          activeSuspensions: [{ id, offender: 9, servedBy: 12 }],
        }),
      ).toMatchObject({
        ok: true,
        draft: {
          player: 9,
          eventType: "twoMinuteSuspensionEnded",
          event: { suspensionId: id },
        },
      });
    });
  }
  for (const phrase of [
    "sub 12 for 7",
    "substitution 12 in for 7",
    "substitute Chris for Ana",
    "12 on 7 off",
    "Chris in Ana out",
    "entra doze sai sete",
    "substituição Chris por Ana",
  ]) {
    test(phrase, () => {
      expect(match(phrase)).toMatchObject({
        ok: true,
        draft: {
          player: 7,
          eventType: "substitution",
          event: { playerIn: 12 },
        },
      });
    });
  }
});

describe("shots", () => {
  for (const [phrase, position] of [
    ["9 metres", "9m+"],
    ["long range", "9m+"],
    ["six meters", "6m+"],
    ["seis metros", "6m+"],
    ["break through", "penetration"],
    ["breakthrough", "penetration"],
    ["penetração", "penetration"],
    ["penetration", "penetration"],
    ["right wing", "rightWing"],
    ["ponta direita", "rightWing"],
    ["ala direita", "rightWing"],
    ["asa direita", "rightWing"],
    ["line player", "pivot"],
    ["pivot", "pivot"],
    ["pivô", "pivot"],
    ["other position", "other"],
    ["outra posição", "other"],
    ["unknown position", "unknown"],
    ["position unknown", "unknown"],
    ["unknown spot", "unknown"],
    ["no position", "unknown"],
    ["didn't see position", "unknown"],
    ["posição desconhecida", "unknown"],
    ["sem posição", "unknown"],
    ["não vi a posição", "unknown"],
    ["não vi", "unknown"],
  ] as const) {
    test(phrase, () =>
      expect(match(`7 goal ${phrase}`)).toMatchObject({
        ok: true,
        draft: { event: { position } },
      }),
    );
  }
  for (const [aim, aliases] of Object.entries({
    TopLeft: [
      "high left",
      "upper left",
      "topo esquerdo",
      "canto superior esquerdo",
    ],
    TopRight: [
      "top right",
      "upper right",
      "high right",
      "topo direito",
      "canto superior direito",
    ],
    TopCenter: ["top center", "top centre", "high center", "centro superior"],
    MiddleLeft: ["middle left", "center left", "meio esquerdo"],
    MiddleCenter: ["middle center", "meio centro"],
    MiddleRight: ["middle right", "center right", "meio direito"],
    BottomLeft: ["bottom left", "low left", "canto inferior esquerdo"],
    BottomCenter: [
      "bottom center",
      "bottom centre",
      "low center",
      "centro inferior",
    ],
    BottomRight: ["bottom right", "low right", "canto inferior direito"],
  })) {
    for (const alias of aliases)
      test(alias, () =>
        expect(match(`7 goal from 9m ${alias}`)).toMatchObject({
          ok: true,
          draft: { event: { aim } },
        }),
      );
  }
  for (const [phrase, direction] of [
    ["remate defendido", "OnTarget"],
    ["remate falhado", "OffTarget"],
    ["remate ao lado", "OffTarget"],
    ["remate ao poste", "Post"],
    ["remate bloqueado", "Blocked"],
    ["shot saved no goal", "OnTarget"],
    ["missed a goal", "OffTarget"],
    ["shot hit crossbar", "Post"],
    ["shot went wide", "OffTarget"],
  ] as const)
    test(phrase, () =>
      expect(match(`7 ${phrase} from 9m`)).toMatchObject({
        ok: true,
        draft: { event: { goal: false, direction, position: "9m+" } },
      }),
    );
  test("a goal sector turns a non-goal or missed shot into an on-target shot", () => {
    for (const phrase of [
      "7 remate falhado canto superior direito nove metros",
      "7 no goal top right from 9m",
      "7 missed top right from 9m",
      "7 shot top right from 9m",
    ])
      expect(match(phrase)).toMatchObject({
        ok: true,
        draft: {
          player: 7,
          event: {
            goal: false,
            direction: "OnTarget",
            aim: "TopRight",
            position: "9m+",
          },
        },
      });
  });
  test("rejects explicit off-target, blocked or post shots with a goal sector", () => {
    for (const phrase of [
      "7 remate ao lado canto superior direito nove metros",
      "7 shot wide top right from 9m",
      "7 shot blocked top right from 9m",
      "7 shot hit the post top right from 9m",
    ])
      expect(match(phrase)).toEqual({
        ok: false,
        reason: "Say one event and one outcome",
      });
  });
  test("on target is consistent with a goal", () =>
    expect(match("7 goal on target from 9m")).toMatchObject({
      ok: true,
      draft: { event: { goal: true, direction: "OnTarget", position: "9m+" } },
    }));
  test("unsupported distances do not identify players or silently assume positions", () => {
    for (const distance of [
      "7m",
      "seven meters",
      "sete metros",
      "7 metres",
      "12 meters",
    ]) {
      expect(match(`goal from ${distance}`)).toEqual({
        ok: false,
        reason: "Identify one player for this event",
      });
      expect(match(`goal by 9 from ${distance}`)).toMatchObject({
        ok: true,
        draft: { player: 9, event: { position: "other" } },
        notes: [expect.stringContaining("as other")],
      });
    }
  });
  test("rejects shots without an explicit position or unknown hint", () =>
    expect(match("number seven goal")).toEqual({
      ok: false,
      reason: "Where was the shot taken from?",
    }));
});

describe("player references", () => {
  for (const [words, number] of [
    ["twenty-one", 21],
    ["vinte e um", 21],
    ["trinta e três", 33],
    ["forty two", 42],
    ["noventa e nove", 99],
    ["ninety-nine", 99],
    ["zero", 0],
    ["quatorze", 14],
    ["dezesseis", 16],
  ] as const) {
    test(words, () => {
      expect(normalize(words)).toBe(String(number));
      expect(
        match(`${words} goal from 9m`, { players: [{ number, name: "Rita" }] }),
      ).toMatchObject({ ok: true, draft: { player: number } });
    });
  }
  test("the Portuguese article um is not a second player", () =>
    expect(match("7 foi um golo de nove metros")).toMatchObject({
      ok: true,
      draft: { player: 7 },
    }));
  test("normalizes names and rejects duplicates unless a number disambiguates", () => {
    const roster = {
      players: [
        { number: 7, name: "Ána" },
        { number: 9, name: "Ana" },
      ],
    };
    expect(match("Ana goal from 9m", roster)).toEqual({
      ok: false,
      reason: "Identify one player for this event",
    });
    expect(match("Ána number 9 goal from 9m", roster)).toMatchObject({
      ok: true,
      draft: { player: 9 },
    });
    expect(match("Ána number 9 goal from 9m").ok).toBe(false);
  });
  test("resolves a named suspension server", () =>
    expect(match("Bea dois minutos cumpridos por Chris")).toMatchObject({
      ok: true,
      draft: { player: 9, event: { servedBy: 12 } },
    }));
});

for (const [phrase, reason] of [
  ["   ", "No speech heard"],
  ["99 goal from 9 meter", "Player #99 is not on the roster"],
  ["7 scored? no", "Say one affirmative event"],
  ["7 shot missed on target", "Say one event and one outcome"],
  ["7 goal top right bottom left", "Say one shot position and one aim"],
  ["7 goal from 6m and 9m", "Say one shot position and one aim"],
  ["7 yellow card red card", "Say one event and one outcome"],
  ["12 for 700", "Player #700 is not on the roster"],
  ["12 for 7 and 15", "Identify exactly one incoming and one outgoing player"],
  ["7 suspension served by someone", "Identify who serves the suspension"],
  ["7 two minutes served by 99", "Server #99 is not on the roster"],
  ["7m", "No matching event in that phrase"],
  ["goal from 9.5 meters", "Say whole numbers separately"],
  ["7 unknown goal", "Identify one player for this event"],
  ["7 one on one", "No matching event in that phrase"],
  ["7 不 goal", "Identify one player for this event"],
])
  test(`rejection: ${phrase}`, () =>
    expect(match(phrase)).toEqual({ ok: false, reason }));

test("retains particles inside full names and Portuguese goal locations", () => {
  expect(
    match("João da Silva golo da ponta esquerda no canto superior esquerdo", {
      players: [{ number: 7, name: "João da Silva" }],
    }),
  ).toMatchObject({
    ok: true,
    draft: {
      player: 7,
      event: { position: "leftWing", goal: true, aim: "TopLeft" },
    },
  });
});
test("jersey numbers can match the integer roster beyond two digits", () => {
  expect(
    match("112 goal from 9m", { players: [{ number: 112, name: "Sandra" }] }),
  ).toMatchObject({ ok: true, draft: { player: 112 } });
});
