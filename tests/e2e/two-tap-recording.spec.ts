import { testClientId } from "@/testing/clientId";
import { expect, test } from "./fixtures";
import { E2E_TEAM_ID } from "./seedE2eData";

test.skip(!process.env.CLERK_SECRET_KEY, "Requires Clerk");

async function seedEightPlayerMatch(page: import("@playwright/test").Page) {
  const extraPlayers = [
    { id: testClientId(201), teamId: E2E_TEAM_ID, name: "Diogo", number: 1 },
    { id: testClientId(202), teamId: E2E_TEAM_ID, name: "Pedro", number: 4 },
    { id: testClientId(203), teamId: E2E_TEAM_ID, name: "Casey", number: 9 },
    { id: testClientId(204), teamId: E2E_TEAM_ID, name: "Rui", number: 14 },
    { id: testClientId(205), teamId: E2E_TEAM_ID, name: "Lucas", number: 19 },
    { id: testClientId(206), teamId: E2E_TEAM_ID, name: "Mateus", number: 23 },
  ];
  const res = await page.request.post("/api/collections/team-players", {
    data: extraPlayers,
  });
  expect(res.ok()).toBeTruthy();

  const button = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: typeof name === "string" });
  await page.goto("/new-game");
  await button("Start Game").click();
  await button("Set Starting Lineup").click();
  // Select 7 starters, leaving #9 Casey on the bench.
  for (const label of [
    "#1 Diogo",
    "#4 Pedro",
    "#7 Alex",
    "#12 Blake",
    "#14 Rui",
    "#19 Lucas",
    "#23 Mateus",
  ]) {
    await button(label).click();
  }
  await button("Save Lineup").click();
  await button("Start first half").click();
  await expect(button("Quick goal")).toBeEnabled({ timeout: 15_000 });
  return button;
}

test("2-tap Goal, + Details enrichment, Back step, on-court quick actions, bench prompt, and edit/delete earlier play", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const button = await seedEightPlayerMatch(page);

  // 1. Two-tap Goal -> Player
  await button("Quick goal").click();
  await expect(
    page.getByRole("heading", { name: "Who scored?" }),
  ).toBeVisible();
  await button("#7 Alex").click();
  await expect(button("Reconcile score")).toHaveText("1 – 0");
  await expect(page.getByText("+ Details").first()).toBeVisible();

  // Reload and confirm quick goal persists without "other" position
  await page.reload();
  await expect(button("Reconcile score")).toHaveText("1 – 0");
  await expect(page.getByText("+ Details").first()).toBeVisible();

  // Enrich via tapping the event row (+ Details); retry after reload in case
  // SSR renders the row before React attaches client click handlers.
  await expect(async () => {
    await page.getByText("#7 Alex · Shot").first().click();
    await expect(
      page.getByRole("heading", { name: "Add shot details" }),
    ).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  await button("Left Wing").click();
  await button("Top left").click();
  await button("Save changes").click();
  await expect(
    page.getByText(/left wing · on target · top left/i),
  ).toBeVisible();
  await expect(page.getByText("+ Details")).toHaveCount(0);

  // 2. Interactive On-Court Player quick sheet -> Goal & Sub out
  await page.locator('[data-player="12"]').click();
  await expect(page.getByRole("heading", { name: "#12 Blake" })).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Goal", exact: true })
    .click();
  await expect(button("Reconcile score")).toHaveText("2 – 0");

  // Sub out #12 Blake -> #9 Casey enters
  await page.locator('[data-player="12"]').click();
  await button("Sub out").click();
  await expect(
    page.getByRole("heading", { name: "Pick Player Entering" }),
  ).toBeVisible();
  await button("#9 Casey").click();
  await expect(page.locator('[data-player="9"]')).toBeVisible();
  await expect(page.locator('[data-player="12"]')).toHaveCount(0);

  // 3. Bench-player attribution prompt -> Sub in for...
  await button("Quick goal").click();
  await button("#12 Blake").click();
  await expect(button("Reconcile score")).toHaveText("3 – 0");
  await expect(page.getByText("#12 Blake is on the bench.")).toBeVisible();
  await button("Sub in for…").click();
  await expect(
    page.getByRole("heading", { name: "Sub #12 Blake in for…" }),
  ).toBeVisible();
  await button("#9 Casey").click();
  await expect(page.locator('[data-player="12"]')).toBeVisible();
  await expect(page.locator('[data-player="9"]')).toHaveCount(0);
  await expect(page.getByText("#12 Blake is on the bench.")).toHaveCount(0);

  // 4. BACK step + Skip/Unknown preserving first-tap timestamp
  await button("Pause").click();
  await button("Resume").waitFor();
  await button("Match controls").click();
  await page.getByText("Adjust clock", { exact: true }).click();
  await page.getByLabel("Elapsed time (MM:SS)").fill("08:15");
  await button("Set clock").click();
  await expect(page.getByRole("timer")).toHaveText("08:15");

  await button("Attack").click();
  await button("Shot").click();
  await button("#7 Alex").click();
  await button("Left Wing").click();
  await button("Back").click();
  await button("Back").click();
  await expect(
    page.getByRole("heading", { name: "Pick a Player" }),
  ).toBeVisible();
  await button("#14 Rui").click();
  await button("Skip / Unknown").click();
  await button("Post").click();
  await expect(page.getByText("#14 Rui · Shot")).toBeVisible();
  await expect(page.getByText("08:15").first()).toBeVisible();

  // 5. Delete an earlier play (#7 Alex's enriched goal) while keeping later plays intact
  await page.getByText("#7 Alex · Shot").first().click();
  await button("Delete play").click();
  await expect(
    page.getByRole("heading", { name: "Delete this play?" }),
  ).toBeVisible();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete play", exact: true })
    .click();
  await expect(button("Reconcile score")).toHaveText("2 – 0");
  await expect(page.getByText("#7 Alex · Shot")).toHaveCount(0);
  await expect(page.getByText("#14 Rui · Shot")).toBeVisible();
});
