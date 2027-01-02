import type {
  PlayerEventDraft,
  ShotAim,
  ShotOutcome,
  ShotSituation,
  ShotZone,
} from "@/datamodel";

// Match the longest phrase at each offset. Retain every distinct meaning
// so a second, incompatible phrase cannot silently override the first.
function phrases<T extends string>(groups: Record<T, string[]>) {
  const byPhrase = new Map<string, T>();
  for (const key in groups)
    for (const phrase of groups[key]) byPhrase.set(phrase, key);
  const alternatives = [...byPhrase.keys()].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(
    String.raw`\b(?:${alternatives.join("|")})\b`,
    "g",
  );
  return (text: string) => {
    const values = new Set<T>();
    const rest = text
      .replace(pattern, (phrase) => {
        const meaning = byPhrase.get(phrase);
        if (meaning) values.add(meaning);
        return " ";
      })
      .replace(/ +/g, " ")
      .trim();
    const value = values.values().next().value;
    return { rest, value, conflict: values.size > 1 };
  };
}

export const events = phrases({
  sevenMeterConceded: [
    "7m conceded",
    "conceded 7m",
    "penalty conceded",
    "conceded penalty",
    "7m sofrido",
  ],
  provoked7meter: [
    "provoked 7m",
    "provoked 7",
    "earned 7m",
    "earned penalty",
    "7m earned",
    "7m provocado",
  ],
  provoked2min: [
    "provoked 2min",
    "provoked 2",
    "earned 2min",
    "2min provocados",
  ],
  twoMinuteSuspensionEnded: [
    "end 2min suspension",
    "end 2min",
    "end suspension",
    "2min suspension over",
    "2min suspension ended",
    "suspension over",
    "suspension ended",
    "back on",
    "fim da exclusao",
  ],
  twoMinuteSuspension: ["2min suspension", "suspension", "2min", "exclusao"],
  yellowCard: ["yellow card", "cartao amarelo"],
  redCard: ["red card", "cartao vermelho"],
  dribbleFault: ["dribble fault", "double dribble", "drible duplo"],
  lostBall: ["lost ball", "turnover", "perda de bola"],
  offensiveFoul: ["forcing", "offensive foul", "falta ofensiva"],
  offensiveFoulDrawn: ["offensive foul drawn", "falta ofensiva sofrida"],
  oneOnOneLost: ["1 on 1 lost", "lost 1 on 1", "1 contra 1 perdido"],
  interception: ["interception", "steal", "intercecao", "intercepcao"],
  travelling: ["travelling", "traveling", "steps", "passos"],
  blockedShot: [
    "blocked shot",
    "blocked the shot",
    "blocked a shot",
    "bloqueou o remate",
    "bloqueio",
  ],
  shot: ["shot", "shoot", "shoots", "shooting", "remate", "rematou"],
} satisfies Record<
  Exclude<PlayerEventDraft["eventType"], "substitution">,
  string[]
>);

export const outcomes = phrases({
  goal: ["goal", "score", "scored", "scores", "gol", "golo", "marcou"],
  saved: [
    "saved",
    "save",
    "saved the goal",
    "saved goal",
    "defendido",
    "defesa",
  ],
  missed: [
    "miss",
    "missed",
    "missed the goal",
    "missed a goal",
    "missed goal",
    "wide",
    "went wide",
    "off target",
    "ao lado",
    "falhou",
  ],
  post: ["post", "woodwork", "crossbar", "poste", "barra"],
  blocked: ["block", "blocked", "bloqueado"],
} satisfies Record<ShotOutcome, string[]>);

export const situations = phrases({
  fastBreak: ["fast break", "counter attack", "contra ataque"],
  sevenMeter: ["7m throw", "seven meter throw", "penalty throw", "livre de 7m"],
  freeThrow: ["free throw", "livre direto", "golpe franco"],
  throwIn: ["throw in", "sideline throw", "reposicao lateral"],
  emptyNet: ["empty net", "baliza vazia"],
} satisfies Record<Exclude<ShotSituation, "openPlay">, string[]>);

export const zones = phrases({
  "9m": ["9m", "long range"],
  "6m": ["6m"],
  penetration: ["break through", "breakthrough", "penetration", "penetracao"],
  rightWing: ["right wing", "ponta direita", "ala direita", "asa direita"],
  leftWing: ["left wing", "ponta esquerda", "ala esquerda", "asa esquerda"],
  pivot: ["line player", "pivot", "pivo"],
} satisfies Record<Exclude<ShotZone, "unknown">, string[]>);

export const aims = phrases({
  TopLeft: [
    "top left",
    "upper left",
    "high left",
    "topo esquerdo",
    "canto superior esquerdo",
  ],
  TopCenter: ["top center", "top centre", "high center", "centro superior"],
  TopRight: [
    "top right",
    "upper right",
    "high right",
    "topo direito",
    "canto superior direito",
  ],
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
} satisfies Record<ShotAim, string[]>);
