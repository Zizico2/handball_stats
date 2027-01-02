import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { startGameWithLineupAndFirstHalf } from "./helpers/activeGame";

const hasAuth = Boolean(process.env.CLERK_SECRET_KEY);

const timer = (page: Page) => page.getByRole("timer", { name: "Match clock" });

async function readSeconds(page: Page) {
  const [minutes, seconds] = ((await timer(page).textContent()) ?? "")
    .split(":")
    .map(Number);
  return minutes * 60 + seconds;
}

test.describe("halftime confirmation and recovery", () => {
  test.skip(!hasAuth, "Requires CLERK_SECRET_KEY for Clerk testing helpers.");

  test("confirms before starting halftime and recovers back to the first half", async ({
    page,
  }) => {
    test.setTimeout(90_000);

    await page.setViewportSize({ width: 360, height: 844 });
    await startGameWithLineupAndFirstHalf(page);

    await expect.poll(() => readSeconds(page)).toBeGreaterThanOrEqual(2);

    // Clicking Start halftime opens a confirmation dialog focused on Cancel.
    await page
      .getByRole("button", { name: "Start halftime", exact: true })
      .click();
    const dialog = page.getByRole("alertdialog", { name: "Start halftime?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/First half clock is at \d{2}:\d{2}\./);

    const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
    await expect(cancel).toBeFocused();
    await cancel.click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByText("First half · Running")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Pause", exact: true }),
    ).toBeVisible();

    // Confirming Start halftime enters halftime and preserves the clock.
    await page
      .getByRole("button", { name: "Start halftime", exact: true })
      .click();
    await expect(dialog).toBeVisible();
    await dialog
      .getByRole("button", { name: "Start halftime", exact: true })
      .click();

    await expect(page.getByText("Halftime · Break")).toBeVisible({
      timeout: 15_000,
    });
    const halftimeClock = (await timer(page).textContent()) ?? "";
    expect(await readSeconds(page)).toBeGreaterThanOrEqual(2);

    const returnButton = page.getByRole("button", {
      name: "Return to first half",
      exact: true,
    });
    await expect(returnButton).toBeVisible();
    const returnBox = await returnButton.boundingBox();
    expect(returnBox?.height).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);

    // Returning to first half restores first half paused at the preserved time.
    await returnButton.click();
    await expect(page.getByText("First half · Paused")).toBeVisible({
      timeout: 15_000,
    });
    await expect(timer(page)).toHaveText(halftimeClock);

    const resume = page.getByRole("button", { name: "Resume", exact: true });
    await expect(resume).toBeEnabled();
    await resume.click();
    await expect(page.getByText("First half · Running")).toBeVisible({
      timeout: 15_000,
    });

    // Recording events continues normally after returning to the first half.
    const attack = page.getByRole("button", { name: "Attack" });
    await expect(attack).toBeEnabled({ timeout: 15_000 });
    await attack.click();
    await page.getByRole("button", { name: "Shot" }).click();
    await page.getByRole("button", { name: /#7/ }).click();
    await page.getByRole("button", { name: "9m", exact: true }).click();
    await page.getByRole("button", { name: "Top left" }).click();
    await page.getByRole("button", { name: "Goal", exact: true }).click();
    await expect(page.getByText(/Goal · 9m · Top left/)).toBeVisible({
      timeout: 15_000,
    });
  });
});
