import type {
  TranscriptMatch,
  VoiceExtraction,
  VoiceMatchContext,
} from "../buildVoiceDraft";
import { voiceDraftFromExtraction } from "../buildVoiceDraft";
import { normalize } from "./normalize";
import { aims, events, outcomes, positions } from "./vocabulary";

type Command = Partial<VoiceExtraction> & {
  player: number;
  eventType: NonNullable<VoiceExtraction["eventType"]>;
};
type Failure = { ok: false; reason: string };
function reject(reason: string): Failure {
  return { ok: false, reason };
}

// Keep the full reference intact, including particles in names like "João da Silva".
function playerNumber(
  reference: string,
  context: VoiceMatchContext,
): number | null {
  const text = reference
    .replace(/\b(number|player|numero|jogador)\b/g, " ")
    .replace(/ +/g, " ")
    .trim();
  if (/^\d+$/.test(text))
    return Number.isSafeInteger(Number(text)) ? Number(text) : null;
  if (!text) return null;
  const matches = context.players.filter(({ name, number }) => {
    const full = normalize(name);
    return (
      full &&
      (text === full ||
        text === `${full} ${number}` ||
        text === `${number} ${full}`)
    );
  });
  return matches.length === 1 ? matches[0].number : null;
}

const substitutions = [
  /^(?:sub(?:stitute|stitution)? )?(.+?) (?:in )?for (.+)$/,
  /^(.+) on (.+) off$/,
  /^(.+) in (.+) out$/,
  /^entra (.+) sai (.+)$/,
  /^(?:substituicao )?(.+) por (.+)$/,
];
function substitution(
  text: string,
  context: VoiceMatchContext,
): Command | Failure {
  for (const pattern of substitutions) {
    const parts = text.match(pattern);
    if (!parts) continue;
    const playerIn = playerNumber(parts[1], context);
    const player = playerNumber(parts[2], context);
    if (playerIn === null || player === null)
      return reject("Identify exactly one incoming and one outgoing player");
    return { eventType: "substitution", player, playerIn };
  }
  return reject("No matching event in that phrase");
}

const filler = new Set(
  "from the into corner hit was by for da do de na ao por pelo".split(" "),
);

const directions = {
  goal: "OnTarget",
  saved: "OnTarget",
  missed: "OffTarget",
  offTarget: "OffTarget",
  blocked: "Blocked",
  post: "Post",
} as const;
function parseCommand(
  text: string,
  context: VoiceMatchContext,
): Command | Failure {
  if (!text) return reject("No speech heard");
  // Check relationships before stripping event words or location phrases.
  if (
    /\b(?:by|from the|from|for|into|por|de|da|do|pelo|number|numero|(?<!line )player|jogador)$/.test(
      text,
    ) ||
    /\b(?:from|de) \d+\b/.test(text) ||
    /\b(?:by|for|por) (?:goal|shot|yellow card|red card)\b/.test(text)
  )
    return reject("Complete the player or location reference");
  const normalizedPhrases = text
    .replace(
      /\b(?:no goal|not a goal|did not score|didn t score|nao foi golo?|sem golo?|nao marcou(?: golo?)?)\b/g,
      "shot",
    )
    .replace(
      /\b(?:no position|without position|did not see(?: the)? position|didn t see(?: the)? position|don t know(?: the)? position|sem posicao|nao vi(?: a posicao)?)\b/g,
      "unknown position",
    );
  const withoutGoal = text.replace(
    /\b(?:no goal|not a goal|did not score|didn t score|nao foi golo?|sem golo?|nao marcou(?: golo?)?)\b/g,
    "shot",
  );
  if (
    /\b(no|not|never|didn t|wasn t|disallowed|cancelled|canceled|instead|or|nao|anulado|ou)\b/.test(
      normalizedPhrases,
    )
  )
    return reject("Say one affirmative event");
  const event = events(normalizedPhrases);
  // "On target" is compatible with a goal or save, but not a miss.
  const onTarget = /\bon target\b/.test(event.rest);
  const outcome = outcomes(event.rest.replace(/\bon target\b/g, " "));
  const result = outcome.value ?? (onTarget ? "saved" : undefined);
  if (
    event.conflict ||
    outcome.conflict ||
    (onTarget && result && directions[result] !== "OnTarget") ||
    (text !== withoutGoal && outcome.value === "goal")
  )
    return reject("Say one event and one outcome");
  // A save without a shot, or a save by someone, can name the goalkeeper.
  if (
    outcome.value === "saved" &&
    (!events(text).value ||
      /\b(?:saved?|defesa|defendido) (?:by|por|pelo)\b/.test(text))
  )
    return reject("Say who took the shot that was saved");
  if (!event.value && !result) return substitution(text, context);
  const eventType =
    event.value ?? (outcome.value === "blocked" ? "blockedShot" : "shot");
  if (eventType !== "shot" && result && event.value)
    return reject("Say one event and one outcome");

  let remaining = outcome.rest;
  let servedBy: number | null = null;
  if (eventType === "twoMinuteSuspension") {
    const [offender, server, ...extra] = remaining.split(
      /\b(?:served by|cumprida por|cumpridos por)\b/,
    );
    if (server !== undefined) {
      servedBy = playerNumber(server, context);
      if (servedBy === null || extra.length)
        return reject("Identify who serves the suspension");
      remaining = offender;
    }
  }
  const position = positions(remaining);
  const aim = aims(position.rest);
  const distances = aim.rest.match(/\b\d+m\b/g) ?? [];
  if (
    position.conflict ||
    aim.conflict ||
    distances.length > 1 ||
    (distances.length && position.value)
  )
    return reject("Say one shot position and one aim");
  if (eventType !== "shot" && (position.value || aim.value || distances.length))
    return reject("Only shots have a position or aim");
  if (
    aim.value &&
    (outcome.value === "offTarget" ||
      outcome.value === "blocked" ||
      outcome.value === "post")
  )
    return reject("Say one event and one outcome");

  // Unsupported distances still have units. Never consider them for the jersey.
  const words = aim.rest
    .replace(/\b\d+m\b/g, " ")
    .trim()
    .split(/ +/);
  while (filler.has(words[0])) words.shift();
  while (filler.has(words[words.length - 1])) words.pop();
  const player = playerNumber(words.join(" "), context);
  if (player === null) return reject("Identify one player for this event");
  if (eventType !== "shot") return { eventType, player, servedBy };
  const direction = aim.value ? "OnTarget" : result ? directions[result] : null;
  return {
    eventType,
    player,
    position: position.value ?? (distances.length ? "other" : null),
    notes: distances.length ? [`Recorded ${distances[0]} as other`] : [],
    aim: aim.value ?? null,
    goal: outcome.value === "goal",
    direction,
  };
}

export function matchTranscript(
  transcript: string,
  context: VoiceMatchContext,
): TranscriptMatch {
  if (/\d[.,]\d/.test(transcript))
    return reject("Say whole numbers separately");
  const command = parseCommand(normalize(transcript), context);
  if ("ok" in command) return command;
  const extraction: VoiceExtraction = {
    understood: true,
    reason: "",
    playerIn: null,
    servedBy: null,
    goal: null,
    position: null,
    direction: null,
    aim: null,
    notes: [],
    ...command,
  };
  return voiceDraftFromExtraction(extraction, context);
}
