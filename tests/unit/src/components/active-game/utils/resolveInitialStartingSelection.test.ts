import { describe, expect, test } from "vitest";
import { resolveInitialStartingSelection } from "@/components/active-game/utils/resolveInitialStartingSelection";
import { testClientId } from "@/testing/clientId";

const P7 = testClientId(7);
const P9 = testClientId(9);
const P12 = testClientId(12);

describe("resolveInitialStartingSelection", () => {
  test("uses saved starters when present, ignoring active players", () => {
    expect(
      resolveInitialStartingSelection(
        [P7, P12],
        new Set([P9, P12]),
        new Set([P7, P9, P12]),
      ),
    ).toEqual([P7, P12]);
  });

  test("falls back to active players when no saved starters", () => {
    expect(
      resolveInitialStartingSelection(
        [],
        new Set([P9, P12]),
        new Set([P7, P9, P12]),
      ),
    ).toEqual([P9, P12]);
  });

  test("filters out players no longer on the roster", () => {
    expect(
      resolveInitialStartingSelection(
        [],
        new Set([P7, P12]),
        new Set([P12, P9]),
      ),
    ).toEqual([P12]);
  });
});
