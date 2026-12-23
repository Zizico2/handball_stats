import { isDeepStrictEqual } from "node:util";
import type { PlayerEventDraft } from "@/datamodel";
import type { matcherCases } from "@/voice/matcherCases";

export type Fixture = (typeof matcherCases)[number];
export type Observation = { fixture: Fixture; ms: number } & (
  | { status: "matched"; draft: PlayerEventDraft }
  | { status: "rejected"; reason: string }
  | { status: "failed"; error: string }
);

export function correct(r: Observation) {
  return r.status === "rejected"
    ? r.fixture.expected === null
    : r.status === "matched" && isDeepStrictEqual(r.draft, r.fixture.expected);
}

function rate(count: number, total: number) {
  return total
    ? `${count}/${total} (${((100 * count) / total).toFixed(1)}%)`
    : "n/a";
}
function latency(rows: Observation[]) {
  const times = rows.map((r) => r.ms).sort((a, b) => a - b);
  const percentile = (p: number) =>
    Number(times[Math.ceil(times.length * p) - 1].toFixed(2));
  return times.length
    ? { medianMs: percentile(0.5), p95Ms: percentile(0.95) }
    : null;
}
export function summarize(rows: Observation[]) {
  const completed = rows.filter((r) => r.status !== "failed");
  const failed = rows.filter((r) => r.status === "failed");
  const positives = completed.filter((r) => r.fixture.expected);
  const negatives = completed.filter((r) => !r.fixture.expected);
  const exact = completed.filter(correct).length;
  const errors = {
    eventType: 0,
    primaryPlayer: 0,
    incomingPlayer: 0,
    server: 0,
    suspensionId: 0,
    shotDetails: 0,
  };
  for (const row of positives) {
    const expected = row.fixture.expected;
    if (row.status !== "matched" || !expected) continue;
    const actual = row.draft;
    if (actual.player !== expected.player) errors.primaryPlayer++;
    if (actual.eventType !== expected.eventType) errors.eventType++;
    if (
      actual.eventType === "substitution" &&
      expected.eventType === "substitution" &&
      actual.event.playerIn !== expected.event.playerIn
    )
      errors.incomingPlayer++;
    if (
      actual.eventType === "twoMinuteSuspension" &&
      expected.eventType === "twoMinuteSuspension" &&
      actual.event.servedBy !== expected.event.servedBy
    )
      errors.server++;
    if (
      actual.eventType === "twoMinuteSuspensionEnded" &&
      expected.eventType === "twoMinuteSuspensionEnded" &&
      actual.event.suspensionId !== expected.event.suspensionId
    )
      errors.suspensionId++;
    if (
      actual.eventType === "shot" &&
      expected.eventType === "shot" &&
      !isDeepStrictEqual(actual.event, expected.event)
    )
      errors.shotDetails++;
  }
  return {
    completion: rate(completed.length, rows.length),
    failures: rate(failed.length, rows.length),
    endToEnd: rate(exact, rows.length),
    interpretation: rate(exact, completed.length),
    falseAcceptance: rate(
      negatives.filter((r) => r.status === "matched").length,
      negatives.length,
    ),
    falseRejection: rate(
      positives.filter((r) => r.status === "rejected").length,
      positives.length,
    ),
    errors,
    completedLatency: latency(completed),
    failedLatency: latency(failed),
  };
}

export function reliability(rows: Observation[]) {
  const groups = Map.groupBy(rows, (row) => row.fixture);
  const summary = {
    alwaysCorrect: 0,
    alwaysFailed: [] as string[],
    intermittentFailures: [] as string[],
    inconsistent: [] as string[],
    consistentlyWrong: [] as string[],
  };
  for (const [fixture, attempts] of groups) {
    const completed = attempts.filter((r) => r.status !== "failed");
    if (!completed.length) {
      summary.alwaysFailed.push(fixture.transcript);
      continue;
    }
    if (completed.length !== attempts.length)
      summary.intermittentFailures.push(fixture.transcript);
    const outcomes = completed.map((r) =>
      r.status === "matched" ? r.draft : null,
    );
    if (outcomes.some((value) => !isDeepStrictEqual(value, outcomes[0])))
      summary.inconsistent.push(fixture.transcript);
    else if (attempts.every(correct)) summary.alwaysCorrect++;
    else if (completed.length === attempts.length)
      summary.consistentlyWrong.push(fixture.transcript);
  }
  return summary;
}
