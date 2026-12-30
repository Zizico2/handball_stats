import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { startGameWithLineupAndFirstHalf } from "./helpers/activeGame";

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

      await page.getByRole("button", { name: "Start halftime" }).click();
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
});
