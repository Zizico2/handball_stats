import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  confirmStartHalftime,
  ensureBenchPlayer,
  startGameWithLineupAndFirstHalf,
} from "./helpers/activeGame";

const hasAuth = Boolean(process.env.CLERK_SECRET_KEY);
async function substituteAlexForCasey(page: Page) {
  const pickManually = page.getByRole("button", {
    name: /Pick players manually/,
  });
  await expect(async () => {
    await page.getByRole("button", { name: "Substitution" }).click();
    await expect(pickManually).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await pickManually.click();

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

  await expect(page.getByText("On Court (2)")).toBeVisible({ timeout: 15_000 });
  await expect(
    page.locator("[data-player]", { hasText: "#9 Casey" }),
  ).toBeVisible();
  await expect(
    page.locator("[data-player]", { hasText: "#7 Alex" }),
  ).toHaveCount(0);
}

async function openStartingLineupDialog(page: Page) {
  await page.getByRole("button", { name: "Set Starting Lineup" }).click();
  await expect(
    page.getByRole("heading", { name: "Define Starting Lineup" }),
  ).toBeVisible();
}

function lineupCheckbox(page: Page, label: string) {
  return page.getByRole("button", { name: label, exact: true });
}

test.describe("second-half starting lineup preselect", () => {
  test.skip(!hasAuth, "Requires CLERK_SECRET_KEY for Clerk testing helpers.");

  test("toggles selection from the full row and via keyboard", async ({
    page,
  }) => {
    test.setTimeout(90_000);

    await startGameWithLineupAndFirstHalf(page);
    await confirmStartHalftime(page);
    await openStartingLineupDialog(page);

    const alex = lineupCheckbox(page, "#7 Alex");
    await expect(alex).toHaveAttribute("aria-pressed", "true");

    // Verify the trailing edge of the entire tile accepts taps.
    const alexRow = alex;
    await alexRow.click({ trial: true });
    const alexBox = await alexRow.boundingBox();
    expect(alexBox).not.toBeNull();
    if (alexBox == null) {
      throw new Error("Expected Alex row label bounding box");
    }
    expect(alexBox.width).toBeGreaterThan(100);
    await page.mouse.click(
      alexBox.x + alexBox.width - 8,
      alexBox.y + alexBox.height / 2,
    );
    await expect(alex).toHaveAttribute("aria-pressed", "false");

    await alex.focus();
    await page.keyboard.press("Space");
    await expect(alex).toHaveAttribute("aria-pressed", "true");
  });

  test("preselects end-of-first-half on-court players after a substitution", async ({
    page,
  }) => {
    test.setTimeout(90_000);

    await startGameWithLineupAndFirstHalf(page);
    await ensureBenchPlayer(page.request);
    await page.reload();
    await expect(page.getByRole("button", { name: "Attack" })).toBeEnabled({
      timeout: 15_000,
    });

    await substituteAlexForCasey(page);

    await confirmStartHalftime(page);
    await expect(
      page.getByRole("button", { name: "Set Starting Lineup" }),
    ).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "Set Starting Lineup" }).click();
    await expect(
      page.getByRole("heading", { name: "Define Starting Lineup" }),
    ).toBeVisible();

    await expect(
      page.getByRole("button", { name: "#9 Casey", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("button", { name: "#12 Blake", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("button", { name: "#7 Alex", exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
  });
});
