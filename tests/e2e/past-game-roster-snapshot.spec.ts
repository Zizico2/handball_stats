import { readFile } from "node:fs/promises";
import {
  type APIRequestContext,
  type APIResponse,
  expect,
  test,
} from "@playwright/test";
import { testClientId } from "@/testing/clientId";
import { refreshE2eSession } from "./e2eAuth";

const hasE2eCredentials = Boolean(
  process.env.CLERK_SECRET_KEY && process.env.E2E_RESET_TOKEN,
);

const TEAM = { id: testClientId(601), name: "Snapshot Home" } as const;
const PLAYERS = [
  { id: testClientId(611), teamId: TEAM.id, name: "Alex", number: 7 },
  { id: testClientId(612), teamId: TEAM.id, name: "Blake", number: 12 },
] as const;

async function expectOk(response: APIResponse) {
  if (!response.ok()) {
    throw new Error(
      `Request to ${response.url()} failed: ${response.status()} ${await response.text()}`,
    );
  }
}

async function resetUser(request: APIRequestContext) {
  const token = process.env.E2E_RESET_TOKEN;
  if (!token) {
    throw new Error("E2E_RESET_TOKEN is required for roster snapshot cleanup");
  }

  const response = await request.post("/api/e2e/reset", {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.status()).toBe(204);
}

async function seedRoster(request: APIRequestContext) {
  await expectOk(
    await request.post("/api/collections/teams", { data: [TEAM] }),
  );
  await expectOk(
    await request.post("/api/collections/team-players", { data: PLAYERS }),
  );
}

test.describe("past game roster snapshot", () => {
  test.skip(
    !hasE2eCredentials,
    "Requires Clerk and E2E reset credentials for isolated lifecycle data.",
  );

  test.beforeEach(async ({ page }) => {
    const request = await refreshE2eSession(page);
    await resetUser(request);
    await seedRoster(request);
  });

  test.afterEach(async ({ page }) => {
    const request = await refreshE2eSession(page);
    await resetUser(request);
  });

  test("preserves match-day scorer name after reassigning shirt number on the team", async ({
    page,
  }) => {
    test.setTimeout(120_000);

    await page.goto("/new-game");
    await expect(page.getByRole("heading", { name: "New Game" })).toBeVisible();

    const startGame = page.getByRole("button", { name: "Start Game" });
    await expect(startGame).toBeEnabled({ timeout: 15_000 });
    await startGame.click();

    await expect(page).toHaveURL(/\/active-game/);
    await page.getByRole("button", { name: "Set Starting Lineup" }).click();
    await expect(
      page.getByRole("heading", { name: "Define Starting Lineup" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "#7 Alex", exact: true }).click();
    await page.getByRole("button", { name: "#12 Blake", exact: true }).click();
    await page.getByRole("button", { name: "Save Lineup" }).click();
    await expect(
      page.getByRole("heading", { name: "Define Starting Lineup" }),
    ).toBeHidden({ timeout: 15_000 });

    await page.getByRole("button", { name: "Start First Half" }).click();
    const attack = page.getByRole("button", { name: "Attack" });
    await expect(attack).toBeEnabled({ timeout: 15_000 });

    await attack.click();
    await page.getByRole("button", { name: "Shot" }).click();
    await page.getByRole("button", { name: /#7/ }).click();
    await page.getByRole("button", { name: "9m+" }).click();
    await page.getByRole("button", { name: "Top left" }).click();
    await page.getByRole("button", { name: "Goal", exact: true }).click();
    await expect(page.getByText(/on target/)).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole("button", { name: "Match controls" }).click();
    await page.getByRole("menuitem", { name: "End Match" }).click();
    await expect(
      page.getByRole("heading", { name: "End match?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "End match" }).click();

    await expect(page).toHaveURL(/\/past-games\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: TEAM.name })).toBeVisible({
      timeout: 15_000,
    });

    // Edit the team roster: remove #7 Alex and assign #7 to Sofia.
    await page.goto("/create-teams");
    await expect(page.getByRole("heading", { name: TEAM.name })).toBeVisible({
      timeout: 15_000,
    });

    const alexRow = page.getByRole("listitem").filter({ hasText: "Alex" });
    await expect(alexRow).toBeVisible({ timeout: 15_000 });
    await alexRow.getByRole("button", { name: "Remove" }).click();
    await expect(alexRow).toBeHidden({ timeout: 15_000 });

    await page.getByRole("button", { name: "Add Player", exact: true }).click();
    const addPlayerDialog = page.getByRole("dialog", { name: "Add Player" });
    await expect(addPlayerDialog).toBeVisible();
    await addPlayerDialog.getByLabel("Player Name").fill("Sofia");
    await addPlayerDialog.getByLabel("Player Number").fill("7");
    await addPlayerDialog
      .getByRole("button", { name: "Add Player", exact: true })
      .click();
    await expect(addPlayerDialog).toBeHidden({ timeout: 15_000 });
    await expect(
      page.getByRole("listitem").filter({ hasText: "Sofia" }),
    ).toBeVisible({ timeout: 15_000 });

    // Reopen Past Games and verify the match still credits #7 Alex, not Sofia.
    await page.goto("/past-games");
    await expect(
      page.getByRole("heading", { name: "Past Games", exact: true }),
    ).toBeVisible({ timeout: 15_000 });

    const pastGame = page.getByRole("link", { name: new RegExp(TEAM.name) });
    await pastGame.click();
    await expect(page).toHaveURL(/\/past-games\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: TEAM.name })).toBeVisible({
      timeout: 15_000,
    });

    const goalItem = page
      .getByRole("listitem")
      .filter({ hasText: /on target/i });
    await expect(goalItem).toContainText("#7 Alex");
    await expect(goalItem).not.toContainText("Sofia");
    await expect(page.getByText(/Sofia/)).toHaveCount(0);
    await expect(page.getByText(/Legacy match roster/)).toHaveCount(0);

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export event log CSV" }).click();
    const download = await downloadPromise;
    const downloadPath = await download.path();
    expect(downloadPath).not.toBeNull();
    const csv = await readFile(downloadPath as string, "utf8");
    const shotRow = csv
      .split(/\r?\n/)
      .find((row) => row.split(",").includes("shot"));
    expect(shotRow).toBeDefined();
    expect(shotRow).toContain(PLAYERS[0].id);
    expect(shotRow).toContain("Alex");
    expect(shotRow).not.toContain("Sofia");
  });
});
