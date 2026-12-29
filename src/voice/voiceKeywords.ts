export function sanitizeVoiceKeywords(keywords: string[]): string[] {
  const unique = new Set<string>();
  for (const keyword of keywords) {
    const cleaned = keyword.replace(/[\r\n<>]/g, " ").trim();
    if (!cleaned || cleaned.length > 80) {
      continue;
    }
    unique.add(cleaned);
    if (unique.size >= 40) {
      break;
    }
  }
  return [...unique];
}

export function voiceKeywords(
  players: Array<{ number: number; name: string }>,
): string[] {
  const seeds = [
    "goal",
    "shot",
    "left wing",
    "right wing",
    "pivot",
    "seven meter",
    "two minute",
    "interception",
    "yellow card",
    "red card",
    "substitution",
    "travelling",
    "dribble fault",
  ];
  // Names are harder to transcribe than numbers. Give the entire roster priority.
  return sanitizeVoiceKeywords([
    ...players.map((player) => player.name),
    ...seeds,
    ...players.map((player) => String(player.number)),
  ]);
}
