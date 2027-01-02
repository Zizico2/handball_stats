import { describe, expect, test } from "vitest";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import {
  computeStartingLineupConstraints,
  formatStartingLineupStatus,
  isStartingTileDisabled,
  resolveInitialStartingSelection,
  toggleStartingSelection,
} from "@/components/active-game/utils/resolveInitialStartingSelection";
import type { ClientId, TeamPlayer } from "@/datamodel";
import { testClientId } from "@/testing/clientId";

const pid = (number: number) => testClientId(200 + number);
const P1 = pid(1);
const P2 = pid(2);
const P3 = pid(3);
const P4 = pid(4);
const P5 = pid(5);
const P6 = pid(6);
const P7 = pid(7);
const P8 = pid(8);
const P9 = pid(9);
const P12 = pid(12);

function makePlayers(numbers: number[]): TeamPlayer[] {
  return numbers.map((number) => ({
    id: pid(number),
    teamId: testClientId(1),
    name: `Player ${number}`,
    number,
    isGoalkeeper: false,
  }));
}

function makeSuspension(
  id: number,
  offenderId: ClientId,
  servedById = offenderId,
): ActiveSuspension {
  return {
    id: testClientId(id),
    offenderId,
    servedById,
    half: "firstHalf",
    elapsedSeconds: 1750,
  };
}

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

  test("excludes disqualified players from active and saved selections", () => {
    expect(
      resolveInitialStartingSelection(
        [],
        new Set([P4, P7, P12]),
        new Set([P4, P7, P12]),
        new Set([P4]),
      ),
    ).toEqual([P7, P12]);

    expect(
      resolveInitialStartingSelection(
        [P4, P7, P12],
        new Set([P7, P12]),
        new Set([P4, P7, P12]),
        new Set([P4]),
      ),
    ).toEqual([P7, P12]);
  });

  test("excludes suspended and disqualified players and enforces maxCount", () => {
    expect(
      resolveInitialStartingSelection(
        [P1, P2, P3, P4, P5, P6, P7],
        new Set(),
        new Set([P1, P2, P3, P4, P5, P6, P7, P8]),
        new Set([P5, P7]),
        4,
      ),
    ).toEqual([P1, P2, P3, P4]);
  });
});

describe("computeStartingLineupConstraints", () => {
  test("allows a full lineup of 7 when no suspensions are active", () => {
    const players = makePlayers([1, 2, 3, 4, 5, 6, 7, 8]);
    const constraints = computeStartingLineupConstraints({
      players,
      currentStartingIds: [],
      activePlayerIds: new Set([P1, P2, P3, P4, P5, P6, P7]),
    });

    expect(constraints.targetCount).toBe(7);
    expect(constraints.initialSelection).toEqual([P1, P2, P3, P4, P5, P6, P7]);
  });

  test("supports reduced second-half lineups for carried-over suspensions and excludes suspended players", () => {
    const players = makePlayers([1, 2, 3, 4, 5, 6, 7, 8]);
    const constraints = computeStartingLineupConstraints({
      players,
      currentStartingIds: [],
      activePlayerIds: new Set([P1, P2, P3, P4, P5, P6, P7]),
      activeSuspensions: [makeSuspension(1, P5, P5)],
    });

    expect(constraints.targetCount).toBe(6);
    expect(constraints.initialSelection).toEqual([P1, P2, P3, P4, P6, P7]);
    expect(constraints.initialSelection).not.toContain(P5);
  });

  test("reduces target count further for overlapping suspensions and small rosters", () => {
    const fullRoster = makePlayers([1, 2, 3, 4, 5, 6, 7, 8]);
    const twoSuspended = computeStartingLineupConstraints({
      players: fullRoster,
      currentStartingIds: [],
      activePlayerIds: new Set([P1, P2, P3, P4, P6]),
      activeSuspensions: [makeSuspension(1, P5, P5), makeSuspension(2, P7, P7)],
    });
    expect(twoSuspended.targetCount).toBe(5);
    expect(twoSuspended.initialSelection).toEqual([P1, P2, P3, P4, P6]);

    // 2-player roster with 1 suspended -> reduced target of 1
    const smallRoster = makePlayers([7, 12]);
    const smallConstraints = computeStartingLineupConstraints({
      players: smallRoster,
      currentStartingIds: [],
      activePlayerIds: new Set([P12]),
      activeSuspensions: [makeSuspension(3, P7, P7)],
    });
    expect(smallConstraints.targetCount).toBe(1);
    expect(smallConstraints.initialSelection).toEqual([P12]);
  });

  test("excludes 3rd-suspension disqualified players from eligible pool and initial selection", () => {
    const players = makePlayers([1, 2, 3, 4, 5, 6, 7]);
    const constraints = computeStartingLineupConstraints({
      players,
      currentStartingIds: [],
      activePlayerIds: new Set([P1, P2, P3, P4, P5, P6, P7]),
      disqualifiedPlayerIds: new Set([P5]),
    });

    expect(constraints.targetCount).toBe(6);
    expect(constraints.initialSelection).toEqual([P1, P2, P3, P4, P6, P7]);
    expect(constraints.excludedIds.has(P5)).toBe(true);
  });
});

describe("PickStarting7Dialog cap and tile states", () => {
  test("prevents selecting more than targetCount (no 8 of 7 or 7 of 6) and re-enables on deselect", () => {
    const sevenSelected = [P1, P2, P3, P4, P5, P6, P7];

    // Cannot add an 8th player when targetCount is 7
    expect(toggleStartingSelection(sevenSelected, P8, 7)).toEqual(
      sevenSelected,
    );
    expect(
      isStartingTileDisabled({
        playerId: P8,
        selected: sevenSelected,
        targetCount: 7,
      }),
    ).toBe(true);

    // Selected players remain enabled so user can deselect them
    expect(
      isStartingTileDisabled({
        playerId: P7,
        selected: sevenSelected,
        targetCount: 7,
      }),
    ).toBe(false);

    const sixSelected = toggleStartingSelection(sevenSelected, P7, 7);
    expect(sixSelected).toEqual([P1, P2, P3, P4, P5, P6]);
    expect(
      isStartingTileDisabled({
        playerId: P8,
        selected: sixSelected,
        targetCount: 7,
      }),
    ).toBe(false);
    expect(toggleStartingSelection(sixSelected, P8, 7)).toEqual([
      P1,
      P2,
      P3,
      P4,
      P5,
      P6,
      P8,
    ]);
  });

  test("caps reduced lineups at 6 of 6 and disables disqualified players", () => {
    const disqualified = new Set([P5]);
    const sixSelected = [P1, P2, P3, P4, P6, P7];

    expect(toggleStartingSelection(sixSelected, P8, 6, disqualified)).toEqual(
      sixSelected,
    );
    expect(
      isStartingTileDisabled({
        playerId: P8,
        selected: sixSelected,
        targetCount: 6,
        disqualifiedPlayerIds: disqualified,
      }),
    ).toBe(true);

    // Even below cap, a disqualified player cannot be selected
    const fiveSelected = toggleStartingSelection(
      sixSelected,
      P7,
      6,
      disqualified,
    );
    expect(toggleStartingSelection(fiveSelected, P5, 6, disqualified)).toEqual(
      fiveSelected,
    );
    expect(
      isStartingTileDisabled({
        playerId: P5,
        selected: fiveSelected,
        targetCount: 6,
        disqualifiedPlayerIds: disqualified,
      }),
    ).toBe(true);
  });
});

describe("formatStartingLineupStatus", () => {
  test("explains active suspension and disqualification reductions", () => {
    expect(formatStartingLineupStatus(7, 7, 0)).toBe("7 of 7");
    expect(formatStartingLineupStatus(6, 6, 1)).toBe(
      "6 of 6 · 1 active 2 min suspension",
    );
    expect(formatStartingLineupStatus(5, 5, 2)).toBe(
      "5 of 5 · 2 active 2 min suspensions",
    );
    expect(formatStartingLineupStatus(6, 6, 1, 1)).toBe(
      "6 of 6 · 1 active 2 min suspension · 1 disqualified",
    );
  });
});
