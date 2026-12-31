import { testClientId } from "@/testing/clientId";
import { expect, test } from "./fixtures";
import { E2E_TEAM_ID } from "./seedE2eData";

test.skip(!process.env.CLERK_SECRET_KEY, "Requires Clerk");

async function seedSevenOnCourt(page: import("@playwright/test").Page) {
  const extraPlayers = [
    { id: testClientId(211), teamId: E2E_TEAM_ID, name: "Diogo", number: 1 },
    { id: testClientId(212), teamId: E2E_TEAM_ID, name: "Pedro", number: 4 },
    { id: testClientId(213), teamId: E2E_TEAM_ID, name: "Tiago", number: 9 },
    { id: testClientId(214), teamId: E2E_TEAM_ID, name: "Rui", number: 14 },
    { id: testClientId(215), teamId: E2E_TEAM_ID, name: "Lucas", number: 19 },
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
  for (const label of [
    "#1 Diogo",
    "#4 Pedro",
    "#7 Alex",
    "#9 Tiago",
    "#12 Blake",
    "#14 Rui",
    "#19 Lucas",
  ]) {
    await button(label).click();
  }
  await button("Save Lineup").click();
  await button("Start first half").click();
  await expect(button("Quick goal")).toBeEnabled({ timeout: 15_000 });
  return button;
}

test("pinned Latest Play bar stays in viewport at 360x740 and supports + Details, one-tap Undo, and Redo", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 740 });
  const button = await seedSevenOnCourt(page);

  // Idle voice dock omits permanent privacy copy while keeping Voice event reachable
  await expect(page.getByText(/Audio goes to/)).toHaveCount(0);
  await expect(button("Voice event")).toBeVisible();

  // Record a 2-tap quick goal -> Latest Play bar appears pinned in viewport
  await button("Quick goal").click();
  await button("#7 Alex").click();
  await expect(button("Reconcile score")).toHaveText("1 – 0");

  const latestBar = page.getByTestId("latest-play-bar");
  await expect(latestBar).toBeVisible();
  await expect(latestBar).toBeInViewport({ ratio: 1 });
  await expect(latestBar).toContainText("#7 Alex");
  await expect(latestBar).toContainText("Goal");

  // One-tap + Details from the pinned bar enriches the quick goal
  await latestBar.getByRole("button", { name: /Add details/ }).click();
  await expect(
    page.getByRole("heading", { name: "Add shot details" }),
  ).toBeVisible();
  await button("Pivot").click();
  await button("Save changes").click();
  await expect(page.getByText(/pivot · on target/i)).toBeVisible();

  // One-tap Undo from the pinned bar deletes immediately and offers Redo
  await latestBar.getByRole("button", { name: /Quick undo/ }).click();
  await expect(button("Reconcile score")).toHaveText("0 – 0");
  await expect(latestBar).toContainText(/Undid/i);

  // Tapping Redo restores the goal and score
  await latestBar.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(button("Reconcile score")).toHaveText("1 – 0");
  await expect(latestBar).toContainText("#7 Alex");
  await expect(latestBar).toContainText("Goal");
});

test("desktop renders 3-column on-court grid and pinned Latest Play header", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 840 });
  const button = await seedSevenOnCourt(page);

  // Verify on-court tiles are 56px+ and laid out in a 3-column grid
  const p1Box = await page.locator('[data-player="1"]').boundingBox();
  const p4Box = await page.locator('[data-player="4"]').boundingBox();
  const p7Box = await page.locator('[data-player="7"]').boundingBox();
  const p9Box = await page.locator('[data-player="9"]').boundingBox();
  expect(p1Box).not.toBeNull();
  expect(p4Box).not.toBeNull();
  expect(p7Box).not.toBeNull();
  expect(p9Box).not.toBeNull();
  if (!p1Box || !p4Box || !p7Box || !p9Box) throw new Error("Missing boxes");

  expect(p1Box.height).toBeGreaterThanOrEqual(56);
  expect(Math.abs(p1Box.y - p4Box.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(p4Box.y - p7Box.y)).toBeLessThanOrEqual(2);
  expect(p9Box.y).toBeGreaterThan(p1Box.y + p1Box.height - 2);

  await button("Quick goal").click();
  await button("#12 Blake").click();
  const latestBar = page.getByTestId("latest-play-bar");
  await expect(latestBar).toBeVisible();
  await expect(latestBar).toContainText("#12 Blake");
  await expect(latestBar).toContainText("Goal");
});
