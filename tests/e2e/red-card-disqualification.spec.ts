import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { startGameWithLineupAndFirstHalf } from "./helpers/activeGame";

const hasAuth = Boolean(process.env.CLERK_SECRET_KEY);

async function giveRedCard(page: Page, playerName: string) {
  await page.getByRole("button", { name: "Sanction" }).click();
  await page.getByRole("button", { name: "Red Card", exact: true }).click();
  await page.getByRole("button", { name: playerName, exact: true }).click();
}

async function confirmUndoLastEvent(page: Page, undoButtonName: RegExp) {
  const undoButton = page.getByRole("button", { name: undoButtonName });
  await expect(undoButton).toBeEnabled({ timeout: 15_000 });
  await undoButton.click();

  await expect(
    page.getByRole("heading", { name: "Undo last event?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Undo event" }).click();
}

test.describe("red-card disqualification", () => {
  test.skip(!hasAuth, "Requires CLERK_SECRET_KEY for Clerk testing helpers.");

  test("removes player from court, blocks event entry, restores on undo, and excludes from second-half lineup", async ({
    page,
  }) => {
    test.setTimeout(90_000);

    await startGameWithLineupAndFirstHalf(page);

    const onCourtChip = (label: string) =>
      page.locator("[data-player]", { hasText: label });

    await expect(page.getByText("On Court (2)")).toBeVisible();
    await expect(onCourtChip("#7 Alex")).toBeVisible();
    await expect(onCourtChip("#12 Blake")).toBeVisible();

    await giveRedCard(page, "#7 Alex");

    await expect(page.getByText("On Court (1)")).toBeVisible({
      timeout: 15_000,
    });
    await expect(onCourtChip("#7 Alex")).toHaveCount(0);
    await expect(onCourtChip("#12 Blake")).toBeVisible();

    await page.getByRole("button", { name: "Attack" }).click();
    await page.getByRole("button", { name: "Shot", exact: true }).click();
    const disqualifiedShotTile = page.getByRole("button", {
      name: /#7 Alex · Red card/,
    });
    await expect(disqualifiedShotTile).toBeVisible();
    await expect(disqualifiedShotTile).toBeDisabled();
    await page.getByRole("button", { name: "Close" }).click();

    await confirmUndoLastEvent(page, /Undo: #7 Alex — Red Card/);

    await expect(page.getByText("On Court (2)")).toBeVisible({
      timeout: 15_000,
    });
    await expect(onCourtChip("#7 Alex")).toBeVisible();

    await page.getByRole("button", { name: "Attack" }).click();
    await page.getByRole("button", { name: "Shot", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "#7 Alex", exact: true }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Close" }).click();

    await giveRedCard(page, "#7 Alex");
    await expect(page.getByText("On Court (1)")).toBeVisible({
      timeout: 15_000,
    });
    await expect(onCourtChip("#7 Alex")).toHaveCount(0);

    await page.getByRole("button", { name: "Start Halftime" }).click();
    await expect(
      page.getByRole("button", { name: "Set Starting Lineup" }),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Set Starting Lineup" }).click();

    await expect(
      page.getByRole("heading", { name: "Define Starting Lineup" }),
    ).toBeVisible();

    const disqualifiedStarter = page.getByRole("button", {
      name: /#7 Alex · Red card/,
    });
    await expect(disqualifiedStarter).toBeVisible();
    await expect(disqualifiedStarter).toBeDisabled();
    await expect(disqualifiedStarter).toHaveAttribute("aria-pressed", "false");

    const blakeStarter = page.getByRole("button", {
      name: "#12 Blake",
      exact: true,
    });
    await expect(blakeStarter).toBeEnabled();
    await expect(blakeStarter).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("1 of 1")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Save Lineup" }),
    ).toBeEnabled();
  });
});
