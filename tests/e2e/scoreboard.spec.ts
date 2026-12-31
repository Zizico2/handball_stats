import { expect, test } from "./fixtures";
import { ensureBenchPlayer } from "./helpers/activeGame";

test.skip(!process.env.CLERK_SECRET_KEY, "Requires Clerk");
test("match squad, scoreboard corrections and clock survive reload", async ({
  page,
}) => {
  test.setTimeout(90000);
  const button = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: typeof name === "string" });
  await ensureBenchPlayer(page.request);
  await page.goto("/new-game");
  await page.getByLabel("Opponent", { exact: true }).fill("Porto Azul");
  await button(/Match-day squad/).click();
  await button(/Casey/).click();
  await expect(button(/2 of 3/)).toBeVisible();
  await button("Start Game").click();
  await button("Set Starting Lineup").click();
  await expect(button(/Casey/)).toHaveCount(0);
  await button("#7 Alex").click();
  await button("#12 Blake").click();
  await button("Save Lineup").click();
  await button("Start first half").click();
  await button("Opp +1").click();
  await expect(button("Reconcile score")).toHaveText("0 – 1");
  await button("Pause").click();
  await button("Resume").waitFor();
  await button("Match controls").click();
  await page.getByText("Adjust clock", { exact: true }).click();
  await page.getByLabel("Elapsed time (MM:SS)").fill("12:38");
  await button("Set clock").click();
  await expect(page.getByRole("timer")).toHaveText("12:38");
  await button("Reconcile score").click();
  await page.getByLabel("Reason (optional)").fill("Hall scoreboard");
  await button("E2E Home +1").click();
  await expect(button("Reconcile score")).toHaveText("1 – 1");
  await button("Close").click();
  await page.reload();
  await expect(button("Reconcile score")).toHaveText("1 – 1");
  await expect(page.getByRole("timer")).toHaveText("12:38");
  await expect(page.getByText(/Hall scoreboard/)).toBeVisible();
  await button("Match controls").click();
  await page.getByRole("menuitem", { name: "End match" }).click();
  await button("End match").click();
  await expect(page.getByText("E2E Home 1 – 1 Porto Azul")).toBeVisible();
  await expect(page.getByText(/Hall scoreboard/)).toBeVisible();
  await page.getByRole("link", { name: "Back to past games" }).click();
  await expect(page).toHaveURL(/\/past-games$/);
  await expect(
    page.getByRole("link", { name: /E2E Home 1 – 1 Porto Azul/ }),
  ).toBeVisible();
});

test("away practice uses a custom half and orders the home score first", async ({
  page,
}) => {
  await page.goto("/new-game");
  await page.getByLabel("Opponent", { exact: true }).fill("Almada");
  for (const [label, choice] of [
    ["Playing as", "Away"],
    ["Mode", "Practice"],
    ["Half length", "Custom"],
  ]) {
    await page.getByRole("combobox", { name: label }).click();
    await page.getByRole("option", { name: choice }).click();
  }
  const minutes = page.getByLabel(/Minutes per half/);
  await minutes.fill("0");
  const start = page.getByRole("button", { name: "Start Game" });
  await expect(start).toBeDisabled();
  await minutes.fill("18");
  await start.click();
  await expect(page.getByText("18 min halves")).toBeVisible();
  await expect(page.getByText("Away · Practice")).toBeVisible();
  await page.getByRole("button", { name: "Set Starting Lineup" }).click();
  for (const name of [
    "#7 Alex",
    "#12 Blake",
    "Save Lineup",
    "Start first half",
    "Opp +1",
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
  }
  await expect(
    page.getByRole("button", { name: "Reconcile score" }),
  ).toHaveText("1 – 0");
});
