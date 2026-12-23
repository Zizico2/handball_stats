// Explicit, paid evaluation. One Luna request per fixture per run.
import { parseArgs } from "node:util";
import { matchWithOpenAiModel } from "@/server/voice/matchWithOpenAiModel";
import type { TranscriptMatch } from "@/voice/buildVoiceDraft";
import { matcherCases } from "@/voice/matcherCases";
import { matchTranscript } from "@/voice/rules/matchTranscript";
import {
  correct,
  type Fixture,
  type Observation,
  reliability,
  summarize,
} from "./voice-metrics";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: { runs: { type: "string", default: "1" } },
});
const runs = Number(values.runs);
if (!Number.isSafeInteger(runs) || runs < 1)
  throw new Error("--runs must be a positive integer");
const key = process.env.OPENAI_API_KEY?.trim();
if (!key) throw new Error("Missing OPENAI_API_KEY");

async function evaluate(
  name: string,
  match: (fixture: Fixture) => TranscriptMatch | Promise<TranscriptMatch>,
) {
  const pending = [...matcherCases];
  const results: Observation[] = [];
  async function worker() {
    for (let fixture = pending.shift(); fixture; fixture = pending.shift()) {
      const start = performance.now();
      let result: Observation;
      try {
        const matchResult = await match(fixture);
        const timing = { fixture, ms: performance.now() - start };
        result = matchResult.ok
          ? { ...timing, status: "matched", draft: matchResult.draft }
          : { ...timing, status: "rejected", reason: matchResult.reason };
      } catch (error) {
        result = {
          fixture,
          ms: performance.now() - start,
          status: "failed",
          error: error instanceof Error ? error.name : "Unknown error",
        };
      }
      results.push(result);
      if (!correct(result)) {
        process.exitCode = 1;
        const { fixture: input, ...outcome } = result;
        console.error(name, input.transcript, {
          expected: input.expected,
          ...outcome,
        });
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return results;
}

function report(name: string, rows: Observation[]) {
  console.log(name, JSON.stringify(summarize(rows)));
  for (const language of ["en", "pt"]) {
    console.log(
      name,
      language,
      JSON.stringify(
        summarize(rows.filter((row) => row.fixture.language === language)),
      ),
    );
  }
}
report(
  "Rules",
  await evaluate("Rules", ({ transcript, context }) =>
    matchTranscript(transcript, context),
  ),
);
const luna: Observation[] = [];
for (let run = 1; run <= runs; run++) {
  const name = `Luna run ${run}`;
  const remote = await evaluate(name, ({ transcript, context }) =>
    matchWithOpenAiModel({ matcher: "luna", apiKey: key, transcript, context }),
  );
  report(name, remote);
  luna.push(...remote);
}
if (runs > 1) {
  report("Luna overall", luna);
  console.log("Reliability", JSON.stringify(reliability(luna)));
}
