import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  confirmStartHalftime,
  ensureBenchPlayer,
  startGameWithLineupAndFirstHalf,
} from "./helpers/activeGame";

const hasAuth = Boolean(process.env.CLERK_SECRET_KEY);
// Polling is every two seconds. Allow for a slow development server.
const SYNC = { timeout: 10_000 };

const timer = (page: Page) => page.getByRole("timer", { name: "Match clock" });

async function readSeconds(page: Page) {
  const [minutes, seconds] = ((await timer(page).textContent()) ?? "")
    .split(":")
    .map(Number);
  return minutes * 60 + seconds;
}

test.describe("match clock on two devices", () => {
  test.skip(!hasAuth, "Requires CLERK_SECRET_KEY for Clerk testing helpers.");

  test("a visible second device follows every clock change", async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await startGameWithLineupAndFirstHalf(page);

    // A separate context shares the account but no browser storage or events.
    const context = await browser.newContext({
      baseURL,
      storageState: await page.context().storageState(),
    });
    try {
      const other = await context.newPage();
      await other.goto("/active-game");
      const control = (target: Page, name: string) =>
        target.getByRole("button", { name, exact: true });
      await expect(control(other, "Pause")).toBeVisible({ timeout: 30_000 });
      await expect.poll(() => readSeconds(page)).toBeGreaterThanOrEqual(3);
      expect(
        Math.abs((await readSeconds(page)) - (await readSeconds(other))),
      ).toBeLessThanOrEqual(1);

      await control(page, "Pause").click();
      await expect(control(page, "Resume")).toBeEnabled();
      await expect(control(other, "Resume")).toBeVisible(SYNC);
      const paused = await readSeconds(page);
      await expect(timer(other)).toHaveText(
        (await timer(page).textContent()) ?? "",
      );

      // Stay paused long enough that counting the pause would be visible.
      await page.waitForTimeout(4_000);
      expect(await readSeconds(page)).toBe(paused);

      // Record every value shown so a brief jump back can't go unnoticed.
      await timer(other).evaluate((element) => {
        const shown: string[] = [];
        Object.assign(window, { shownTimes: shown });
        new MutationObserver(() =>
          shown.push(element.textContent ?? ""),
        ).observe(element, {
          characterData: true,
          childList: true,
          subtree: true,
        });
      });
      await control(other, "Resume").click();
      await expect(control(page, "Pause")).toBeVisible(SYNC);
      await expect
        .poll(() => readSeconds(other))
        .toBeGreaterThanOrEqual(paused + 2);
      const shown = await other.evaluate(
        () => (window as unknown as { shownTimes: string[] }).shownTimes,
      );
      expect(shown.length).toBeGreaterThan(0);
      expect(shown).toEqual(shown.toSorted());
      expect(
        Math.abs((await readSeconds(page)) - (await readSeconds(other))),
      ).toBeLessThanOrEqual(1);

      await confirmStartHalftime(page);
      await expect(other.getByText("Halftime · Break")).toBeVisible(SYNC);
      await expect(timer(other)).toHaveText(
        (await timer(page).textContent()) ?? "",
      );

      // The second half needs a lineup, which the other device must also load.
      await page.getByRole("button", { name: "Set Starting Lineup" }).click();
      await page.getByRole("button", { name: "Save Lineup" }).click();
      await page.getByRole("button", { name: "Start second half" }).click();
      await expect(other.getByText("Second half · Running")).toBeVisible(SYNC);
      await expect(other.getByRole("button", { name: "Attack" })).toBeEnabled(
        SYNC,
      );

      await other.getByRole("button", { name: "Match controls" }).click();
      await other.getByRole("menuitem", { name: "End Match" }).click();
      await other.getByRole("button", { name: "End match" }).click();
      await expect(
        page.getByText("No active game.", { exact: false }),
      ).toBeVisible(SYNC);
    } finally {
      await context.close();
    }
  });

  test("a second device syncs live goals, substitutions, and undo without reload", async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await startGameWithLineupAndFirstHalf(page);
    await ensureBenchPlayer(page.request);
    await page.reload();
    await expect(page.getByRole("button", { name: "Attack" })).toBeEnabled({
      timeout: 15_000,
    });

    const context = await browser.newContext({
      baseURL,
      storageState: await page.context().storageState(),
    });
    try {
      const other = await context.newPage();
      await other.goto("/active-game");

      const control = (target: Page, name: string) =>
        target.getByRole("button", { name, exact: true });
      const onCourtChip = (target: Page, label: string) =>
        target.locator("[data-player]", { hasText: label });

      await expect(control(other, "Pause")).toBeVisible({ timeout: 30_000 });
      await expect(other.getByText("0 – 0", { exact: true })).toBeVisible();
      await expect(onCourtChip(other, "#7 Alex")).toBeVisible();
      await expect(onCourtChip(other, "#12 Blake")).toBeVisible();

      // Context 1 records a goal and pauses -> Context 2 updates score, log, and clock.
      await page.getByRole("button", { name: "Attack" }).click();
      await page.getByRole("button", { name: "Shot" }).click();
      await page.getByRole("button", { name: /#7/ }).click();
      await expect(
        page.getByRole("heading", { name: "Pick Shot Position" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "9m+" }).click();
      await expect(
        page.getByRole("heading", { name: "Shot target" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Top left" }).click();
      await expect(
        page.getByRole("heading", { name: "Was it a Goal?" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Goal", exact: true }).click();
      await expect(page.getByText("1 – 0", { exact: true })).toBeVisible({
        timeout: 15_000,
      });

      await control(page, "Pause").click();
      await expect(control(page, "Resume")).toBeEnabled();

      await expect(control(other, "Resume")).toBeVisible(SYNC);
      await expect(other.getByText("1 – 0", { exact: true })).toBeVisible(SYNC);
      await expect(other.getByText(/9m\+/)).toBeVisible(SYNC);
      await expect(other.getByText(/top left/)).toBeVisible(SYNC);

      // Context 1 makes a substitution -> Context 2 updates On Court players.
      await page.getByRole("button", { name: "Substitution" }).click();
      await page.getByRole("button", { name: /Pick players manually/ }).click();
      await expect(
        page.getByRole("heading", { name: "Pick Player Leaving" }),
      ).toBeVisible();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "#7 Alex", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Pick Player Entering" }),
      ).toBeVisible();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "#9 Casey", exact: true })
        .click();

      await expect(
        page.getByRole("button", { name: /Undo: #7 Alex → #9 Casey/ }),
      ).toBeEnabled({ timeout: 15_000 });

      await expect(onCourtChip(other, "#9 Casey")).toBeVisible(SYNC);
      await expect(onCourtChip(other, "#7 Alex")).toHaveCount(0, SYNC);
      await expect(onCourtChip(other, "#12 Blake")).toBeVisible(SYNC);

      // Context 1 undoes the substitution -> Context 2 restores lineup.
      await page
        .getByRole("button", { name: /Undo: #7 Alex → #9 Casey/ })
        .click();
      await expect(
        page.getByRole("heading", { name: "Undo last event?" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Undo event" }).click();

      await expect(onCourtChip(other, "#7 Alex")).toBeVisible(SYNC);
      await expect(onCourtChip(other, "#9 Casey")).toHaveCount(0, SYNC);

      // Context 1 undoes the goal -> Context 2 reverts score and event log.
      await page
        .getByRole("button", { name: /Undo: #7 Alex — Shot \(Goal\)/ })
        .click();
      await expect(
        page.getByRole("heading", { name: "Undo last event?" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Undo event" }).click();

      await expect(other.getByText("0 – 0", { exact: true })).toBeVisible(SYNC);
      await expect(other.getByText(/9m\+/)).toHaveCount(0, SYNC);
      await expect(
        other.getByRole("button", { name: "Undo last event" }),
      ).toBeDisabled(SYNC);

      await control(other, "Opp +1").click();
      await expect(control(page, "Reconcile score")).toHaveText("0 – 1", SYNC);
      await control(page, "Reconcile score").click();
      await control(page, "Opponent -1").click();
      await expect(control(other, "Reconcile score")).toHaveText("0 – 0", SYNC);
    } finally {
      await context.close();
    }
  });
});
