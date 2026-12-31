import type { Page } from "@playwright/test";
import type { ClientId } from "@/datamodel";
import { testClientId } from "@/testing/clientId";
import { expect, test } from "./fixtures";
import { E2E_TEAM_ID, resetE2eData, seedE2eTeam } from "./seedE2eData";

const hasAuth = Boolean(process.env.CLERK_SECRET_KEY);

const VIEWPORTS = [
  { name: "320px", width: 320, height: 720 },
  { name: "390px", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 },
] as const;

async function startActiveGame(
  request: import("@playwright/test").APIRequestContext,
  gameId: ClientId,
) {
  const start = await request.post("/api/collections/games/start", {
    data: {
      id: gameId,
      homeTeamId: E2E_TEAM_ID,
      createdAt: new Date().toISOString(),
    },
  });
  expect(start.ok()).toBeTruthy();
}

async function assertContentGridAlignment(page: Page) {
  const clock = page.getByRole("timer", { name: "Match clock" });
  const warning = page.getByTestId("starting-lineup-prompt");
  const goal = page.getByRole("button", { name: "Quick goal", exact: true });
  const attack = page.getByRole("button", { name: "Attack" });
  const defense = page.getByRole("button", { name: "Defense" });
  const sanction = page.getByRole("button", { name: "Sanction" });
  const substitution = page.getByRole("button", { name: "Substitution" });
  const matchLog = page.getByRole("heading", { name: "Match Log" });

  await expect(clock).toBeVisible();
  await expect(warning).toBeVisible();
  await expect(
    page.getByText(/Starting lineup is not defined yet/i),
  ).toBeVisible();
  await expect(goal).toBeVisible();
  await expect(attack).toBeVisible();
  await expect(matchLog).toBeVisible();

  const clockBox = await clock.boundingBox();
  const warningBox = await warning.boundingBox();
  const goalBox = await goal.boundingBox();
  const attackBox = await attack.boundingBox();
  const defenseBox = await defense.boundingBox();
  const sanctionBox = await sanction.boundingBox();
  const substitutionBox = await substitution.boundingBox();
  const logBox = await matchLog.boundingBox();

  expect(clockBox).not.toBeNull();
  expect(warningBox).not.toBeNull();
  expect(goalBox).not.toBeNull();
  expect(attackBox).not.toBeNull();
  expect(defenseBox).not.toBeNull();
  expect(sanctionBox).not.toBeNull();
  expect(substitutionBox).not.toBeNull();
  expect(logBox).not.toBeNull();
  if (
    clockBox == null ||
    warningBox == null ||
    goalBox == null ||
    attackBox == null ||
    defenseBox == null ||
    sanctionBox == null ||
    substitutionBox == null ||
    logBox == null
  ) {
    throw new Error("Expected Active Game layout bounding boxes");
  }

  // 16px minimum mobile gutters (also holds on desktop via content padding).
  expect(clockBox.x).toBeGreaterThanOrEqual(16);
  expect(warningBox.x).toBeGreaterThanOrEqual(16);
  expect(goalBox.x).toBeGreaterThanOrEqual(16);
  expect(attackBox.x).toBeGreaterThanOrEqual(16);
  expect(logBox.x).toBeGreaterThanOrEqual(16);

  // Clock, warning, event controls, and log share the same content-grid left edge.
  const desktop = (page.viewportSize()?.width ?? 0) >= 900;
  const leftEdges = [clockBox.x, warningBox.x, goalBox.x, attackBox.x];
  if (desktop)
    expect(logBox.x).toBeGreaterThan(sanctionBox.x + sanctionBox.width);
  else leftEdges.push(logBox.x);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.getByRole("region", { name: "Match events" })).toHaveCount(
    1,
  );
  expect(Math.abs(goalBox.width - substitutionBox.width)).toBeLessThanOrEqual(
    1,
  );
  expect(Math.abs(attackBox.width - defenseBox.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(defenseBox.width - sanctionBox.width)).toBeLessThanOrEqual(1);
  const contentLeft = Math.min(...leftEdges);
  for (const left of leftEdges) {
    expect(Math.abs(left - contentLeft)).toBeLessThanOrEqual(2);
  }

  // Event buttons keep ≥56px touch targets and do not collide.
  for (const box of [
    goalBox,
    substitutionBox,
    attackBox,
    defenseBox,
    sanctionBox,
  ]) {
    expect(box.y + box.height).toBeLessThanOrEqual(
      page.viewportSize()?.height ?? 0,
    );
    expect(box.width).toBeGreaterThanOrEqual(56);
    expect(box.height).toBeGreaterThanOrEqual(56);
  }
  expect(goalBox.x + goalBox.width).toBeLessThanOrEqual(substitutionBox.x);
  expect(goalBox.y + goalBox.height).toBeLessThanOrEqual(attackBox.y);
  expect(substitutionBox.y + substitutionBox.height).toBeLessThanOrEqual(
    sanctionBox.y,
  );
  expect(attackBox.x + attackBox.width).toBeLessThanOrEqual(defenseBox.x);
  expect(defenseBox.x + defenseBox.width).toBeLessThanOrEqual(sanctionBox.x);
}

test.describe("home hub and match UX polish", () => {
  test.skip(!hasAuth, "Requires CLERK_SECRET_KEY for Clerk testing helpers.");

  test("signed-in home shows start-game hub with recent game link", async ({
    page,
  }) => {
    await page.goto("/");

    const hub = page.getByTestId("home-hub");
    await expect(hub).toHaveAttribute("data-hub-kind", "start-game", {
      timeout: 15_000,
    });
    await expect(
      page.getByRole("heading", { name: "Start a game" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Start a game" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /E2E Home/ })).toBeVisible();
  });

  test("signed-in home shows create-team hub when user has no teams", async ({
    page,
  }) => {
    await resetE2eData(page.request);

    await page.goto("/");

    const hub = page.getByTestId("home-hub");
    await expect(hub).toHaveAttribute("data-hub-kind", "create-team", {
      timeout: 15_000,
    });
    await expect(
      page.getByRole("heading", { name: "Create your first team" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Create team" }),
    ).toBeVisible();
  });

  test("signed-in home shows add-players hub when roster is empty", async ({
    page,
  }) => {
    await resetE2eData(page.request);
    await seedE2eTeam(page.request);

    await page.goto("/");

    const hub = page.getByTestId("home-hub");
    await expect(hub).toHaveAttribute("data-hub-kind", "add-players", {
      timeout: 15_000,
    });
    await expect(
      page.getByRole("heading", { name: "Add players to your team" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add players" }),
    ).toBeVisible();
  });

  test("signed-in home shows resume-match hub with phase and clock", async ({
    page,
  }) => {
    await startActiveGame(page.request, testClientId(140));

    await page.goto("/");

    const hub = page.getByTestId("home-hub");
    await expect(hub).toHaveAttribute("data-hub-kind", "resume-match", {
      timeout: 15_000,
    });
    await expect(
      page.getByRole("heading", { name: "Resume your match" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Resume match" }),
    ).toBeVisible();
    await expect(page.getByTestId("home-hub-match-status")).toBeVisible();
    await expect(page.getByText("Not started")).toBeVisible();
    await expect(page.getByText("Ready")).toBeVisible();
  });

  test("new game blocks empty roster and links to team setup", async ({
    page,
  }) => {
    await resetE2eData(page.request);
    await seedE2eTeam(page.request);

    await page.goto("/new-game");

    await expect(page.getByText(/needs at least 1 player/i)).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("link", { name: "Add players" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Start Game" }),
    ).toBeDisabled();
  });

  for (const viewport of VIEWPORTS) {
    test(`active game layout at ${viewport.name} keeps gutters and touch targets`, async ({
      page,
    }) => {
      await startActiveGame(page.request, testClientId(150 + viewport.width));

      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto("/active-game");

      await expect(page.getByText("E2E Home", { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await assertContentGridAlignment(page);
    });
  }

  test("end-match confirmation focuses Cancel", async ({ page }) => {
    await startActiveGame(page.request, testClientId(190));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/active-game");

    await expect(page.getByText("E2E Home", { exact: true })).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole("button", { name: "Match controls" }).click();
    await page.getByRole("menuitem", { name: "End Match" }).click();
    await expect(
      page.getByRole("heading", { name: "End match?" }),
    ).toBeVisible();

    const continueMatch = page.getByRole("button", { name: "Cancel" });
    await expect(continueMatch).toBeVisible();
    await expect(continueMatch).toBeFocused();

    await continueMatch.click();
    await expect(page.getByRole("heading", { name: "End match?" })).toHaveCount(
      0,
    );
  });
});
