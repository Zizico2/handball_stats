import { expect, test } from "./fixtures";

const hasAuth = Boolean(process.env.CLERK_SECRET_KEY);

test.describe("shot event creation", () => {
  test.skip(!hasAuth, "Requires CLERK_SECRET_KEY for Clerk testing helpers.");

  test("records shot position through the live event dialogs", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    await page.goto("/new-game");

    await expect(page.getByRole("heading", { name: "New Game" })).toBeVisible();

    const startGame = page.getByRole("button", { name: "Start Game" });
    await expect(startGame).toBeEnabled({ timeout: 15_000 });
    await startGame.click();

    await expect(page).toHaveURL(/\/active-game/);
    await expect(
      page.getByRole("button", { name: "Set Starting Lineup" }),
    ).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "Set Starting Lineup" }).click();
    await expect(
      page.getByRole("heading", { name: "Define Starting Lineup" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "#7 Alex", exact: true }).click();
    await page.getByRole("button", { name: "#12 Blake", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save Lineup" })).toBeEnabled(
      { timeout: 5_000 },
    );
    await page.getByRole("button", { name: "Save Lineup" }).click();

    await page.getByRole("button", { name: "Start First Half" }).click();

    const attack = page.getByRole("button", { name: "Attack" });
    await expect(attack).toBeEnabled({ timeout: 15_000 });
    await attack.click();

    await page.getByRole("button", { name: "Shot" }).click();
    await page.getByRole("button", { name: /#7/ }).click();
    await expect(
      page.getByRole("heading", { name: "Pick Shot Origin" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "9m", exact: true }).click();

    await expect(
      page.getByRole("heading", { name: "Shot target" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Top left" }).click();

    await expect(
      page.getByRole("heading", { name: "Was it a Goal?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Goal", exact: true }).click();

    await expect(page.getByText(/Goal · 9m · Top left/)).toBeVisible({
      timeout: 15_000,
    });

    // Record a 7m throw hitting the post (no zone, no goal-target step).
    await attack.click();
    await page.getByRole("button", { name: "Shot", exact: true }).click();
    await page.getByRole("button", { name: /#12/ }).click();
    await expect(
      page.getByRole("heading", { name: "Pick Shot Origin" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "7m throw", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Shot target" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Post", exact: true }).click();

    await expect(page.getByText(/Post · 7m throw/)).toBeVisible({
      timeout: 15_000,
    });

    // Edit the 7m Post shot: Court zone and Goal target are hidden until
    // situation supports a zone and outcome is on-target.
    await page.getByRole("button", { name: /Edit #12 Blake/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Court zone")).toBeHidden();
    await expect(dialog.getByText("Goal target (optional)")).toBeHidden();

    await dialog.getByRole("button", { name: "Saved", exact: true }).click();
    await expect(dialog.getByText("Goal target (optional)")).toBeVisible();
    await dialog
      .getByRole("button", { name: "Open play", exact: true })
      .click();
    await expect(dialog.getByText("Court zone")).toBeVisible();
    await dialog.getByRole("button", { name: "Unknown", exact: true }).click();
    await dialog
      .getByRole("button", { name: "Bottom right", exact: true })
      .click();
    await dialog
      .getByRole("button", { name: "Save changes", exact: true })
      .click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Saved · Unknown · Bottom right/)).toBeVisible({
      timeout: 15_000,
    });
  });
});
