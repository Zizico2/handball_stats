import { expect, test } from "vitest";
import { voiceKeywords } from "@/voice/voiceKeywords";

test("prioritizes the entire roster over event and number hints", () => {
  const players = Array.from({ length: 20 }, (_, i) => ({
    number: i + 1,
    name: `Player ${i}`,
  }));
  const hints = voiceKeywords(players);
  expect(hints.slice(0, 20)).toEqual(players.map((p) => p.name));
  expect(hints).toContain("goal");
  expect(hints).toContain("1");
  expect(hints).toHaveLength(40);
  expect(hints).not.toContain("20");
});

test("cleans and deduplicates names before budgeting hints", () => {
  const hints = voiceKeywords([
    { name: " Ana ", number: 7 },
    { name: "Ana", number: 9 },
    { name: "", number: 12 },
  ]);
  expect(hints.filter((word) => word === "Ana")).toHaveLength(1);
  expect(hints).not.toContain("");
  expect(hints).toContain("12");
});
