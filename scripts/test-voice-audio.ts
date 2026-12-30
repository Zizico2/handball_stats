import { openAsBlob } from "node:fs";
// Explicit, paid integration check using synthetic audio and a test roster.
import { isDeepStrictEqual, parseArgs } from "node:util";
import type { PlayerEventDraft } from "@/datamodel";
import { matchWithOpenAiModel } from "@/server/voice/matchWithOpenAiModel";
import { transcribeWithOpenAi } from "@/server/voice/openaiTranscribe";
import type { TranscriptMatch } from "@/voice/buildVoiceDraft";
import { matchTranscript } from "@/voice/rules/matchTranscript";
import { voiceKeywords } from "@/voice/voiceKeywords";

const apiKey = process.env.OPENAI_API_KEY?.trim();
if (!apiKey) throw new Error("Missing OPENAI_API_KEY");
const context = {
  players: [
    { number: 7, name: "Alex" },
    { number: 9, name: "Casey" },
    { number: 12, name: "Blake" },
  ],
  activePlayerNumbers: [7, 9],
};
const goal: PlayerEventDraft = {
  eventGroup: "attack",
  eventType: "shot",
  player: 7,
  event: {
    position: "leftWing",
    direction: "OnTarget",
    goal: true,
    aim: "TopLeft",
  },
};
const pairs: Record<string, PlayerEventDraft | null> = {
  // The saved audio fixtures omit the shooting position, so they are now rejected.
  saved: null,
  sub: {
    eventType: "substitution",
    eventGroup: "substitution",
    player: 7,
    event: { playerIn: 12 },
  },
  suspension: {
    eventType: "twoMinuteSuspension",
    eventGroup: "sanction",
    player: 7,
    event: { servedBy: 9 },
  },
  name: { eventType: "yellowCard", eventGroup: "sanction", player: 7 },
  ambiguous: null,
};
type AudioCase = [string, string | null, PlayerEventDraft | null];
const { values } = parseArgs({
  args: process.argv.slice(2),
  options: { challenge: { type: "boolean" } },
});
const clean: AudioCase[] = [
  ["seven-goal.wav", "en", goal],
  ["seven-goal-pt.wav", "pt", goal],
  ["silence.flac", null, null],
];
for (const [name, draft] of Object.entries(pairs)) {
  for (const language of ["en", "pt"])
    clean.push([`${name}-${language}.flac`, language, draft]);
}

// Preserve challenging recordings independently of the clean regression set.
const challenge: AudioCase[] = [
  ["challenge/quiet-en.flac", "en", pairs.saved],
  ["challenge/fast-en.flac", "en", pairs.sub],
  ["challenge/noisy-en.flac", "en", pairs.name],
  ["challenge/clipped-en.flac", "en", pairs.suspension],
  ...Object.entries(pairs).map(
    ([name, draft]): AudioCase => [`challenge/${name}-pt.flac`, "pt", draft],
  ),
];
const cases = values.challenge ? challenge : clean;
async function check(
  expected: PlayerEventDraft | null,
  match: () => TranscriptMatch | Promise<TranscriptMatch>,
) {
  try {
    const result = await match();
    const actual = result.ok ? result.draft : null;
    if (isDeepStrictEqual(actual, expected)) return "pass";
    process.exitCode = 1;
    return result.ok ? JSON.stringify(actual) : result.reason;
  } catch (error) {
    process.exitCode = 1;
    return error instanceof Error ? error.name : "failed";
  }
}
let passed = 0;
for (const [filename, language, expected] of cases) {
  try {
    const { text, languages } = await transcribeWithOpenAi({
      apiKey,
      filename: filename.split("/").at(-1) ?? filename,
      audio: await openAsBlob(`tests/fixtures/${filename}`),
      keywords: voiceKeywords(context.players),
    });
    const codes = languages?.map((item) => item.code) ?? [];
    const detected = language ? codes.includes(language) : text === "";
    if (!detected || (!text && language)) process.exitCode = 1;
    const rules = await check(expected, () => matchTranscript(text, context));
    const luna = text
      ? await check(expected, () =>
          matchWithOpenAiModel({
            matcher: "luna",
            apiKey,
            transcript: text,
            context,
          }),
        )
      : "skipped (empty transcript)";
    if (
      detected &&
      (text || !language) &&
      rules === "pass" &&
      (luna === "pass" || !text)
    )
      passed++;
    console.log(
      filename,
      JSON.stringify({ text, codes, detected, rules, luna }),
    );
  } catch (error) {
    process.exitCode = 1;
    console.error(
      filename,
      "transcription failed",
      error instanceof Error ? error.name : "unknown",
    );
  }
}
console.log(`${passed}/${cases.length} audio fixtures passed`);
