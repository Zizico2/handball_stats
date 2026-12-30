import { describe, expect, test } from "vitest";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import {
  computeStartingLineupConstraints,
  formatStartingLineupStatus,
  isStartingTileDisabled,
  resolveInitialStartingSelection,
  toggleStartingSelection,
} from "@/components/active-game/utils/resolveInitialStartingSelection";
import type { TeamPlayer } from "@/datamodel";
import { testClientId } from "@/testing/clientId";

function makePlayers(numbers: number[]): TeamPlayer[] {
  return numbers.map((number, index) => ({
    id: testClientId(200 + index),
    teamId: testClientId(1),
    name: `Player ${number}`,
    number,
  }));
}

function makeSuspension(
  id: number,
  offender: number,
  servedBy = offender,
): ActiveSuspension {
  return {
    id: testClientId(id),
    offender,
    servedBy,
    half: "firstHalf",
    ellapsedSeconds: 1750,
  };
}

describe("resolveInitialStartingSelection", () => {
  test("uses saved starters when present, ignoring active players", () => {
    expect(
      resolveInitialStartingSelection(
        [7, 12],
        new Set([9, 12]),
        new Set([7, 9, 12]),
      ),
    ).toEqual([7, 12]);
  });

  test("falls back to active players when no saved starters", () => {
    expect(
      resolveInitialStartingSelection(
        [],
        new Set([9, 12]),
        new Set([7, 9, 12]),
      ),
    ).toEqual([9, 12]);
  });

  test("filters out numbers no longer on the roster", () => {
    expect(
      resolveInitialStartingSelection([], new Set([7, 12]), new Set([12, 9])),
    ).toEqual([12]);
  });

  test("excludes suspended and disqualified players and enforces maxCount", () => {
    expect(
      resolveInitialStartingSelection(
        [1, 2, 3, 4, 5, 6, 7],
        new Set(),
        new Set([1, 2, 3, 4, 5, 6, 7, 8]),
        new Set([5, 7]),
        4,
      ),
    ).toEqual([1, 2, 3, 4]);
  });
});

describe("computeStartingLineupConstraints", () => {
  test("allows a full lineup of 7 when no suspensions are active", () => {
    const players = makePlayers([1, 2, 3, 4, 5, 6, 7, 8]);
    const constraints = computeStartingLineupConstraints({
      players,
      currentStartingNumbers: [],
      activePlayerNumbers: new Set([1, 2, 3, 4, 5, 6, 7]),
    });

    expect(constraints.targetCount).toBe(7);
    expect(constraints.initialSelection).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  test("supports reduced second-half lineups for carried-over suspensions and excludes suspended players", () => {
    const players = makePlayers([1, 2, 3, 4, 5, 6, 7, 8]);
    const constraints = computeStartingLineupConstraints({
      players,
      currentStartingNumbers: [],
      activePlayerNumbers: new Set([1, 2, 3, 4, 5, 6, 7]),
      activeSuspensions: [makeSuspension(1, 5, 5)],
    });

    expect(constraints.targetCount).toBe(6);
    expect(constraints.initialSelection).toEqual([1, 2, 3, 4, 6, 7]);
    expect(constraints.initialSelection).not.toContain(5);
  });

  test("reduces target count further for overlapping suspensions and small rosters", () => {
    const fullRoster = makePlayers([1, 2, 3, 4, 5, 6, 7, 8]);
    const twoSuspended = computeStartingLineupConstraints({
      players: fullRoster,
      currentStartingNumbers: [],
      activePlayerNumbers: new Set([1, 2, 3, 4, 6]),
      activeSuspensions: [makeSuspension(1, 5, 5), makeSuspension(2, 7, 7)],
    });
    expect(twoSuspended.targetCount).toBe(5);
    expect(twoSuspended.initialSelection).toEqual([1, 2, 3, 4, 6]);

    // 2-player roster with 1 suspended -> reduced target of 1
    const smallRoster = makePlayers([7, 12]);
    const smallConstraints = computeStartingLineupConstraints({
      players: smallRoster,
      currentStartingNumbers: [],
      activePlayerNumbers: new Set([12]),
      activeSuspensions: [makeSuspension(3, 7, 7)],
    });
    expect(smallConstraints.targetCount).toBe(1);
    expect(smallConstraints.initialSelection).toEqual([12]);
  });

  test("excludes 3rd-suspension disqualified players from eligible pool and initial selection", () => {
    const players = makePlayers([1, 2, 3, 4, 5, 6, 7]);
    const constraints = computeStartingLineupConstraints({
      players,
      currentStartingNumbers: [],
      activePlayerNumbers: new Set([1, 2, 3, 4, 5, 6, 7]),
      disqualifiedPlayerNumbers: new Set([5]),
    });

    expect(constraints.targetCount).toBe(6);
    expect(constraints.initialSelection).toEqual([1, 2, 3, 4, 6, 7]);
    expect(constraints.excludedNumbers.has(5)).toBe(true);
  });
});

describe("PickStarting7Dialog cap and tile states", () => {
  test("prevents selecting more than targetCount (no 8 of 7 or 7 of 6) and re-enables on deselect", () => {
    const sevenSelected = [1, 2, 3, 4, 5, 6, 7];

    // Cannot add an 8th player when targetCount is 7
    expect(toggleStartingSelection(sevenSelected, 8, 7)).toEqual(sevenSelected);
    expect(
      isStartingTileDisabled({
        playerNumber: 8,
        selected: sevenSelected,
        targetCount: 7,
      }),
    ).toBe(true);

    // Selected players remain enabled so user can deselect them
    expect(
      isStartingTileDisabled({
        playerNumber: 7,
        selected: sevenSelected,
        targetCount: 7,
      }),
    ).toBe(false);

    const sixSelected = toggleStartingSelection(sevenSelected, 7, 7);
    expect(sixSelected).toEqual([1, 2, 3, 4, 5, 6]);
    expect(
      isStartingTileDisabled({
        playerNumber: 8,
        selected: sixSelected,
        targetCount: 7,
      }),
    ).toBe(false);
    expect(toggleStartingSelection(sixSelected, 8, 7)).toEqual([
      1, 2, 3, 4, 5, 6, 8,
    ]);
  });

  test("caps reduced lineups at 6 of 6 and disables disqualified players", () => {
    const disqualified = new Set([5]);
    const sixSelected = [1, 2, 3, 4, 6, 7];

    expect(toggleStartingSelection(sixSelected, 8, 6, disqualified)).toEqual(
      sixSelected,
    );
    expect(
      isStartingTileDisabled({
        playerNumber: 8,
        selected: sixSelected,
        targetCount: 6,
        disqualifiedPlayerNumbers: disqualified,
      }),
    ).toBe(true);

    // Even below cap, a disqualified player cannot be selected
    const fiveSelected = toggleStartingSelection(
      sixSelected,
      7,
      6,
      disqualified,
    );
    expect(toggleStartingSelection(fiveSelected, 5, 6, disqualified)).toEqual(
      fiveSelected,
    );
    expect(
      isStartingTileDisabled({
        playerNumber: 5,
        selected: fiveSelected,
        targetCount: 6,
        disqualifiedPlayerNumbers: disqualified,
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
