import { describe, expect, test } from "vitest";
import type { QuickSubPair, TeamPlayer } from "@/datamodel";
import {
  filterQuickSubPairsForRoster,
  quickSubPairReferencesPlayer,
} from "@/lib/quickSubPairs";
import { testClientId } from "@/testing/clientId";

const TEAM_A = testClientId(10);
const TEAM_B = testClientId(20);
const ALEX = testClientId(1);
const BLAIR = testClientId(2);
const CASEY = testClientId(3);
const MISSING = testClientId(99);
const DREW = testClientId(8);

const players: TeamPlayer[] = [
  { id: ALEX, teamId: TEAM_A, name: "Alex", number: 7, isGoalkeeper: false },
  { id: BLAIR, teamId: TEAM_A, name: "Blair", number: 9, isGoalkeeper: false },
  { id: CASEY, teamId: TEAM_B, name: "Casey", number: 7, isGoalkeeper: false },
];

const pairs: QuickSubPair[] = [
  { id: testClientId(4), teamId: TEAM_A, playerAId: ALEX, playerBId: BLAIR },
  { id: testClientId(5), teamId: TEAM_A, playerAId: BLAIR, playerBId: MISSING },
  { id: testClientId(6), teamId: TEAM_B, playerAId: CASEY, playerBId: BLAIR },
];

describe("quickSubPairReferencesPlayer", () => {
  test("matches either side of a pair on the player's team", () => {
    expect(quickSubPairReferencesPlayer(pairs[0], players[0])).toBe(true);
    expect(quickSubPairReferencesPlayer(pairs[0], players[1])).toBe(true);
  });

  test("does not match a player on another team even with the same jersey number", () => {
    expect(quickSubPairReferencesPlayer(pairs[0], players[2])).toBe(false);
  });
});

describe("filterQuickSubPairsForRoster", () => {
  test("keeps only pairs whose two players are rostered on the pair's team", () => {
    expect(filterQuickSubPairsForRoster(pairs, players)).toEqual([pairs[0]]);
  });

  test("does not borrow a player from another team", () => {
    expect(
      filterQuickSubPairsForRoster(
        [
          {
            id: testClientId(7),
            teamId: TEAM_A,
            playerAId: ALEX,
            playerBId: DREW,
          },
        ],
        [
          players[0],
          {
            id: DREW,
            teamId: TEAM_B,
            name: "Drew",
            number: 12,
            isGoalkeeper: false,
          },
        ],
      ),
    ).toEqual([]);
  });
});
