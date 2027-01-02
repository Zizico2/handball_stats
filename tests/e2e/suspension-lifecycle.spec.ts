import { expect, test } from "./fixtures";
import {
  confirmStartHalftime,
  startGameWithLineupAndFirstHalf,
} from "./helpers/activeGame";

const hasAuth = Boolean(process.env.CLERK_SECRET_KEY);

test.describe("two-minute suspension lifecycle", () => {
  test.skip(!hasAuth, "Requires CLERK_SECRET_KEY for Clerk testing helpers.");

  test("shows reduced court count, live countdown, warning chip, confirms a warned event, and ends the suspension", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    await page.goto("/new-game");
    await expect(page.getByRole("heading", { name: "New Game" })).toBeVisible();
    await page.getByRole("button", { name: "Start Game" }).click();

    await expect(
      page.getByRole("button", { name: "Set Starting Lineup" }),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Set Starting Lineup" }).click();
    await page.getByRole("button", { name: "#7 Alex", exact: true }).click();
    await page.getByRole("button", { name: "#12 Blake", exact: true }).click();
    await page.getByRole("button", { name: "Save Lineup" }).click();

    await page.getByRole("button", { name: "Start First Half" }).click();
    await expect(page.getByRole("button", { name: "Attack" })).toBeEnabled({
      timeout: 15_000,
    });
    await expect(page.getByText("On Court (2)")).toBeVisible();

    await page.getByRole("button", { name: "Sanction" }).click();
    await page
      .getByRole("button", { name: "2 Minute Suspension", exact: true })
      .click();
    await page.getByRole("button", { name: /#7 Alex/ }).click();
    await expect(
      page.getByRole("heading", {
        name: "Who Serves the 2 Minute Suspension?",
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Save suspension" }).click();
    await expect(
      page.getByRole("heading", {
        name: "Who Serves the 2 Minute Suspension?",
      }),
    ).toBeHidden();

    // On-court count drops immediately and active suspension countdown appears
    await expect(page.getByText("On Court (1)")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("active-suspensions")).toBeVisible();
    await expect(page.getByTestId("suspension-countdown")).toHaveText(
      /^\d:\d{2}( · Ready to end)?$/,
    );

    await page.getByRole("button", { name: "Attack" }).click();
    await page.getByRole("button", { name: "Shot", exact: true }).click();
    const suspendedPlayer = page.getByRole("button", {
      name: /2 min.*#7 Alex/,
    });
    await expect(suspendedPlayer).toBeVisible({ timeout: 15_000 });
    await suspendedPlayer.click();
    await expect(
      page.getByRole("heading", { name: "Player has an active suspension" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Close", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue anyway" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Continue anyway" }).click();

    await page.getByRole("button", { name: "9m", exact: true }).click();
    await page.getByRole("button", { name: "Top left" }).click();
    await page.getByRole("button", { name: "Goal", exact: true }).click();
    await expect(page.getByText(/Goal · 9m · Top left/)).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole("button", { name: "Sanction" }).click();
    await page.getByRole("button", { name: "End 2 Minute Suspension" }).click();
    await expect(
      page.getByRole("heading", { name: "End 2 Minute Suspension" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: /#7 Alex.*served by #7 Alex/ })
      .click();

    await expect(
      page.getByText("#7 Alex · End 2 Minute Suspension"),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("On Court (2)")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("active-suspensions")).toHaveCount(0);

    await page.getByRole("button", { name: "Attack" }).click();
    await page.getByRole("button", { name: "Shot", exact: true }).click();
    const playerButton = page.getByRole("button", {
      name: "#7 Alex",
      exact: true,
    });
    await expect(playerButton).toBeVisible();
    await playerButton.click();
    await expect(
      page.getByRole("heading", { name: "Pick Shot Origin" }),
    ).toBeVisible();
  });

  test("carries a suspension across halftime into a reduced second-half lineup and restores court count via quick End", async ({
    page,
  }) => {
    test.setTimeout(90_000);

    await startGameWithLineupAndFirstHalf(page);

    await page.getByRole("button", { name: "Sanction" }).click();
    await page
      .getByRole("button", { name: "2 Minute Suspension", exact: true })
      .click();
    await page.getByRole("button", { name: /#7 Alex/ }).click();
    await page.getByRole("button", { name: "Save suspension" }).click();
    await expect(page.getByText("On Court (1)")).toBeVisible({
      timeout: 15_000,
    });

    await confirmStartHalftime(page);
    await expect(
      page.getByRole("button", { name: "Set Starting Lineup" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("active-suspensions")).toBeVisible();

    await page.getByRole("button", { name: "Set Starting Lineup" }).click();
    await expect(
      page.getByText("1 of 1 · 1 active 2 min suspension"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "#12 Blake", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("button", { name: "#7 Alex", exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
    await expect(
      page.getByRole("button", { name: "#7 Alex", exact: true }),
    ).toBeDisabled();

    await page.getByRole("button", { name: "Save Lineup" }).click();
    await page.getByRole("button", { name: "Start Second Half" }).click();
    await expect(page.getByText("On Court (1)")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("active-suspensions")).toBeVisible();

    await page
      .getByRole("button", { name: /End suspension for #7 Alex/ })
      .click();
    await expect(page.getByText("On Court (2)")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("active-suspensions")).toHaveCount(0);
  });
});
