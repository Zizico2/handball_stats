import type { APIRequestContext, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { teamPlayerSchema } from "@/datamodel";
import { testClientId } from "@/testing/clientId";
import { E2E_TEAM_ID } from "../seedE2eData";

const BENCH_PLAYER = {
  id: testClientId(13),
  teamId: E2E_TEAM_ID,
  name: "Casey",
  number: 9,
} as const;

export async function ensureBenchPlayer(request: APIRequestContext) {
  const response = await request.get("/api/collections/team-players");
  expect(response.ok()).toBeTruthy();
  const players = teamPlayerSchema.array().parse(await response.json());
  if (players.some((player) => player.id === BENCH_PLAYER.id)) {
    return;
  }

  const createResponse = await request.post("/api/collections/team-players", {
    data: [BENCH_PLAYER],
  });
  expect(createResponse.ok()).toBeTruthy();
}

export async function startGameWithLineupAndFirstHalf(page: Page) {
  await page.goto("/new-game");
  await expect(page.getByRole("heading", { name: "New Game" })).toBeVisible();

  const startGame = page.getByRole("button", { name: "Start Game" });
  await expect(startGame).toBeEnabled({ timeout: 15_000 });
  await startGame.click();

  await expect(page).toHaveURL(/\/active-game/);
  await expect(
    page.getByRole("button", { name: "Set Starting Lineup" }),
  ).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Set Starting Lineup" }).click();
  await expect(
    page.getByRole("heading", { name: "Define Starting Lineup" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "#7 Alex", exact: true }).click();
  await page.getByRole("button", { name: "#12 Blake", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save Lineup" })).toBeEnabled({
    timeout: 5_000,
  });
  await page.getByRole("button", { name: "Save Lineup" }).click();

  await page.getByRole("button", { name: "Start First Half" }).click();

  const attack = page.getByRole("button", { name: "Attack" });
  await expect(attack).toBeEnabled({ timeout: 15_000 });
}

export async function confirmStartHalftime(page: Page) {
  await page.getByRole("button", { name: "Start halftime" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Start halftime?" });
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: "Start halftime", exact: true })
    .click();
}
