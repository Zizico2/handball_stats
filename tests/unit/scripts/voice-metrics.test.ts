import { expect, test } from "vitest";
import { matcherCases } from "@/voice/matcherCases";
import {
  type Observation,
  reliability,
  summarize,
} from "../../../scripts/voice-metrics";

const positive = matcherCases.find(
  (row) => row.expected?.eventType === "substitution",
);
const negative = matcherCases.find((row) => row.expected === null);
if (!positive || positive.expected?.eventType !== "substitution" || !negative)
  throw Error("Missing evaluation fixtures");
const hit: Observation = {
  fixture: positive,
  ms: 10,
  status: "matched",
  draft: positive.expected,
};
const miss: Observation = {
  fixture: positive,
  ms: 20,
  status: "rejected",
  reason: "ambiguous",
};
const failure: Observation = {
  fixture: negative,
  ms: 500,
  status: "failed",
  error: "timeout",
};

test("provider failures cannot count as correct rejections or distort completed latency", () => {
  expect(
    summarize([
      hit,
      miss,
      { ...hit, fixture: negative },
      { ...miss, fixture: negative },
      failure,
    ]),
  ).toMatchObject({
    completion: "4/5 (80.0%)",
    endToEnd: "2/5 (40.0%)",
    interpretation: "2/4 (50.0%)",
    falseAcceptance: "1/2 (50.0%)",
    falseRejection: "1/2 (50.0%)",
    completedLatency: { medianMs: 10, p95Ms: 20 },
    failedLatency: { medianMs: 500, p95Ms: 500 },
  });
  expect(summarize([failure])).toMatchObject({
    interpretation: "n/a",
    completedLatency: null,
    falseAcceptance: "n/a",
  });
});

test("wrong participants fail exact matching even with the right event type", () => {
  const wrong: Observation = {
    ...hit,
    draft: {
      eventGroup: "substitution",
      eventType: "substitution",
      player: 9,
      event: { playerIn: 15 },
    },
  };
  expect(summarize([wrong])).toMatchObject({
    endToEnd: "0/1 (0.0%)",
    errors: { eventType: 0, primaryPlayer: 1, incomingPlayer: 1 },
  });
  expect(reliability([hit, wrong]).inconsistent).toEqual([positive.transcript]);
});
test("distinguishes changing interpretations from missing responses", () => {
  expect(reliability([hit, miss, failure])).toMatchObject({
    alwaysCorrect: 0,
    inconsistent: [positive.transcript],
    alwaysFailed: [negative.transcript],
  });
  expect(
    reliability([miss, miss, failure, { ...miss, fixture: negative }]),
  ).toMatchObject({
    alwaysCorrect: 0,
    inconsistent: [],
    consistentlyWrong: [positive.transcript],
    intermittentFailures: [negative.transcript],
  });
  expect(reliability([hit, hit]).alwaysCorrect).toBe(1);
});
