import { describe, expect, test } from "vitest";
import { chooseServerTimeSample, sampleServerTime } from "@/lib/serverTime";

describe("server time", () => {
  test("measures the offset from the middle of the round trip", () => {
    expect(sampleServerTime(5_050, 1_000, 1_100)).toEqual({
      offsetMs: 4_000,
      uncertaintyMs: 50,
    });
  });

  test("keeps a precise sample over a slow one that agrees with it", () => {
    const precise = { offsetMs: 100, uncertaintyMs: 10 };
    const slow = { offsetMs: 400, uncertaintyMs: 500 };
    expect(chooseServerTimeSample(precise, slow)).toBe(precise);
    expect(chooseServerTimeSample(slow, precise)).toBe(precise);
  });

  test("accepts a slow sample when the device clock has changed", () => {
    const old = { offsetMs: 100, uncertaintyMs: 10 };
    const next = { offsetMs: 60_000, uncertaintyMs: 500 };
    expect(chooseServerTimeSample(old, next)).toBe(next);
  });
});
