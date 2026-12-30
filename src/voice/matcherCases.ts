import type { ClientId, PlayerEventDraft } from "@/datamodel";
import type { VoiceMatchContext } from "./buildVoiceDraft";

const context: VoiceMatchContext = {
  players: [7, 9, 12, 15, 1, 2, 6].map((number, i) => ({
    number,
    name: ["Alex", "Bea", "Chris", "Dani", "Rui", "Eva", "Leo"][i],
  })),
  activePlayerNumbers: [7, 9],
};
const suspensionId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" as ClientId;
const suspended = {
  ...context,
  activeSuspensions: [
    { id: suspensionId, offender: 7, servedBy: 12 },
    {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" as ClientId,
      offender: 12,
      servedBy: 12,
    },
  ],
};
type ShotDraft = Extract<PlayerEventDraft, { eventType: "shot" }>;
function shot(event: ShotDraft["event"], player = 7): ShotDraft {
  return { eventType: "shot", eventGroup: "attack", player, event };
}
const wingGoal = shot({
  goal: true,
  direction: "OnTarget",
  position: "leftWing",
  aim: "TopLeft",
});
const substitution: PlayerEventDraft = {
  eventType: "substitution",
  eventGroup: "substitution",
  player: 7,
  event: { playerIn: 12 },
};
const block: PlayerEventDraft = {
  eventType: "blockedShot",
  eventGroup: "defense",
  player: 7,
};
const conceded: PlayerEventDraft = {
  eventType: "sevenMeterConceded",
  eventGroup: "defense",
  player: 9,
};
const suspension: PlayerEventDraft = {
  eventType: "twoMinuteSuspension",
  eventGroup: "sanction",
  player: 9,
  event: { servedBy: 12 },
};
// null means the command must not produce a saveable draft.
const goal9m = shot({ goal: true, position: "9m+", direction: "OnTarget" });
const brunoRoster: VoiceMatchContext = {
  players: [{ number: 10, name: "Bruno Matos" }],
};
const rodrigoRoster: VoiceMatchContext = {
  players: [{ number: 6, name: "Rodrigo" }],
};
const commands: [
  "en" | "pt",
  string,
  PlayerEventDraft | null,
  VoiceMatchContext?,
][] = [
  ["en", "7 goal left wing top left", wingGoal],
  ["en", "99 goal from 9 meter", null],
  [
    "en",
    "7 shot saved top left from 9m",
    shot({
      goal: false,
      direction: "OnTarget",
      position: "9m+",
      aim: "TopLeft",
    }),
  ],
  [
    "en",
    "7 shot on target from 9m",
    shot({ goal: false, direction: "OnTarget", position: "9m+" }),
  ],
  ["en", "7 no goal", null],
  ["en", "7 no goal from 9m", null],
  [
    "en",
    "7 no goal top right from 9m",
    shot({
      goal: false,
      direction: "OnTarget",
      position: "9m+",
      aim: "TopRight",
    }),
  ],
  [
    "en",
    "7 missed top right from 9m",
    shot({
      goal: false,
      direction: "OnTarget",
      position: "9m+",
      aim: "TopRight",
    }),
  ],
  [
    "en",
    "7 shot top right from 9m",
    shot({
      goal: false,
      direction: "OnTarget",
      position: "9m+",
      aim: "TopRight",
    }),
  ],
  [
    "pt",
    "Bruno Matos, remate falhado, canto superior direito, nove metros.",
    shot(
      {
        goal: false,
        direction: "OnTarget",
        position: "9m+",
        aim: "TopRight",
      },
      10,
    ),
    brunoRoster,
  ],
  [
    "pt",
    "Bruno Matos, remate falhado, nove metros.",
    shot({ goal: false, direction: "OffTarget", position: "9m+" }, 10),
    brunoRoster,
  ],
  [
    "pt",
    "Bruno Matos, remate ao lado, canto superior direito, nove metros.",
    null,
    brunoRoster,
  ],
  ["en", "7 shot wide top right from 9m", null],
  ["en", "7 shot blocked top right from 9m", null],
  ["pt", "Remate canto superior direito, golo, Rodrigo.", null, rodrigoRoster],
  [
    "pt",
    "Remate canto superior direito, golo, Rodrigo, posição desconhecida.",
    shot(
      {
        goal: true,
        direction: "OnTarget",
        position: "unknown",
        aim: "TopRight",
      },
      6,
    ),
    rodrigoRoster,
  ],
  ["en", "7 goal", null],
  [
    "en",
    "7 goal unknown position",
    shot({ goal: true, direction: "OnTarget", position: "unknown" }),
  ],
  [
    "en",
    "7 shot blocked didn't see position",
    shot({ goal: false, direction: "Blocked", position: "unknown" }),
  ],
  [
    "pt",
    "7 golo não vi a posição",
    shot({ goal: true, direction: "OnTarget", position: "unknown" }),
  ],
  ["en", "7 for 7", null],
  ["en", "12 for 15", null],
  ["en", "9 for 7", null],
  ["pt", "sete golo asa esquerda topo esquerdo", wingGoal],
  ["en", "7 shot from left wing", null],
  ["en", "12 for 7", substitution],
  ["en", "9 two minutes served by 12", null],
  ["en", "7 shot blocked", null],
  [
    "en",
    "7 shot blocked from 9m",
    shot({ goal: false, direction: "Blocked", position: "9m+" }),
  ],
  [
    "en",
    "9 blocked shot",
    { eventType: "blockedShot", eventGroup: "defense", player: 9 },
  ],
  [
    "en",
    "Bea interception",
    { eventType: "interception", eventGroup: "defense", player: 9 },
  ],
  [
    "en",
    "7 yellow card",
    { eventType: "yellowCard", eventGroup: "sanction", player: 7 },
  ],
  [
    "en",
    "9 goal from 9 meters",
    shot({ goal: true, direction: "OnTarget", position: "9m+" }, 9),
  ],
  [
    "en",
    "7 missed the goal from the right wing",
    shot({ goal: false, direction: "OffTarget", position: "rightWing" }),
  ],
  [
    "en",
    "Alex scored from the left wing into the top right corner",
    shot({
      goal: true,
      direction: "OnTarget",
      position: "leftWing",
      aim: "TopRight",
    }),
  ],
  [
    "en",
    "7 shot hit the post from 9m",
    shot({ goal: false, direction: "Post", position: "9m+" }),
  ],
  ["en", "99 goal from 9m", null],
  ["en", "end suspension 12", null, suspended],
  [
    "en",
    "end suspension 7",
    {
      eventType: "twoMinuteSuspensionEnded",
      eventGroup: "sanction",
      player: 7,
      event: { suspensionId },
    },
    suspended,
  ],
  ["en", "end suspension 9", null, suspended],
  ["en", "7 goal disallowed", null],
  ["en", "7 no yellow card", null],
  ["pt", "sete não marcou gol", null],
  ["en", "7 shot was not saved", null],
  ["en", "7 goal saved from 9m", null],
  ["en", "7 shot saved wide from 9m", null],
  ["pt", "Número sete, remate defendido.", null],
  [
    "pt",
    "Número sete, remate defendido de seis metros.",
    shot({ goal: false, direction: "OnTarget", position: "6m+" }),
  ],
  // These can name the goalkeeper instead of the shooter.
  ["en", "12 save", null],
  ["en", "12 saved, no goal", null],
  ["en", "shot saved by 12", null],
  ["pt", "defesa do 12", null],
  ["en", "7 yellow card red card", null],
  ["en", "7 goal or 7 interception", null],
  ["en", "7 goal right wing left wing", null],
  ["en", "7 goal top right bottom left from 9m", null],
  ["en", "7 one on one won", null],
  ["en", "goal from 7 meters", null],
  ["en", "shot saved from 7 metres", null],
  ["en", "7 blocked the shot", block],
  ["en", "7 blocked a shot", block],
  [
    "en",
    "7 shot was blocked from 6m",
    shot({ goal: false, direction: "Blocked", position: "6m+" }),
  ],
  ["en", "7m conceded by 9", conceded],
  ["en", "9 seven metre conceded", conceded],
  [
    "en",
    "9 earned 7m",
    { eventType: "provoked7meter", eventGroup: "attack", player: 9 },
  ],
  ["en", "112 for 7", null],
  ["en", "12 for 7 and 15", null],
  ["en", "number 12 for number 7", substitution],
  ["en", "Chris for Alex", substitution],
  ["pt", "entra Chris sai Alex", substitution],
  [
    "en",
    "9 two minute suspension served by Chris",
    suspension,
    { ...context, activePlayerNumbers: [7, 9, 12] },
  ],
  ["en", "12 suspension", null],
  [
    "en",
    "12 suspension served by 7",
    { ...suspension, player: 12, event: { servedBy: 7 } },
  ],
  ["pt", "12 exclusão", null],
  ["pt", "9 exclusão cumprida por 12", null],
  [
    "pt",
    "12 exclusão cumprida por 7",
    { ...suspension, player: 12, event: { servedBy: 7 } },
  ],
  ["en", "9 two minutes served by someone", null],
  ["en", "9 two minute suspension", { ...suspension, event: { servedBy: 9 } }],
  ["pt", "sete golo da ponta esquerda canto superior esquerdo", wingGoal],
  ["pt", "Sete, gol, ala esquerda, topo esquerdo.", wingGoal],
  [
    "pt",
    "Bea cartão vermelho",
    { eventType: "redCard", eventGroup: "sanction", player: 9 },
  ],
  [
    "pt",
    "vinte e um golo da ponta esquerda canto superior esquerdo",
    { ...wingGoal, player: 21 },
    { players: [{ number: 21, name: "Rita" }] },
  ],
  [
    "en",
    "twenty one goal left wing top left",
    { ...wingGoal, player: 21 },
    { players: [{ number: 21, name: "Rita" }] },
  ],
  ["pt", "um golo", null],
  ["pt", "um gol", null],
  ["pt", "marcou um golo", null],
  ["pt", "marcou um gol", null],
  ["pt", "um remate defendido", null],
  ["pt", "foi um remate", null],
  ["pt", "7 marcou um golo de nove metros", goal9m],
  ["pt", "o sete marcou um golo de nove metros", goal9m],
  ["pt", "número um marcou um golo de nove metros", { ...goal9m, player: 1 }],
  ["pt", "Alex marcou um gol de nove metros", goal9m],
  [
    "pt",
    "sete um contra um perdido",
    { player: 7, eventType: "oneOnOneLost", eventGroup: "defense" },
  ],
  ["pt", "dois minutos", null],
  [
    "pt",
    "fim da exclusão do sete",
    {
      player: 7,
      eventType: "twoMinuteSuspensionEnded",
      eventGroup: "sanction",
      event: { suspensionId },
    },
    suspended,
  ],
  [
    "pt",
    "sete golo de seis metros",
    shot({ position: "6m+", direction: "OnTarget", goal: true }),
  ],
  ["pt", "golo de seis metros", null],
  [
    "pt",
    "doze exclusão cumprida por sete",
    { ...suspension, player: 12, event: { servedBy: 7 } },
  ],
  ["en", "goal from nine", null],
  ["en", "goal from 7", null],
  ["en", "7 goal by", null],
  ["en", "7 shot was saved by", null],
  ["en", "7 blocked by", null],
  ["en", "7 goal by number", null],
  ["en", "7 goal from the", null],
  ["en", "7 goal for", null],
  ["en", "seven, no, nine scored from 9m", null],
  [
    "en",
    "Alex goal from 9m",
    null,
    {
      players: [
        { number: 7, name: "Alex" },
        { number: 9, name: "Alex" },
      ],
    },
  ],
  ["en", "7 and 9 scored from 9m", null],
  ["en", "seven time out", null],
  ["en", "goal by number seven from 9m", goal9m],
  [
    "en",
    "seven scored from the right wing",
    shot({ goal: true, direction: "OnTarget", position: "rightWing" }),
  ],
  ["en", "two minutes", null],
  ["en", "one on one lost", null],
];
export const matcherCases = commands.map(
  ([language, transcript, expected, roster = context]) => ({
    language,
    transcript,
    expected,
    context: roster,
  }),
);
