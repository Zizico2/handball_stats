import { expect, test } from "./fixtures";

const hasAuth = Boolean(process.env.CLERK_SECRET_KEY);

test.use({ viewport: { width: 360, height: 740 } });

test.describe("mobile navigation drawer", () => {
  test.skip(!hasAuth, "Requires CLERK_SECRET_KEY for Clerk testing helpers.");

  test("closes after navigating to another page and when tapping the current route", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByTestId("home-hub")).toBeVisible();

    const toggle = page.getByRole("button", { name: "Open navigation" });
    const drawer = page.getByRole("dialog", { name: "Arcazzi" });

    await expect(toggle).toBeVisible();
    await expect(drawer).toBeHidden();

    // Open drawer and navigate to Teams.
    await toggle.click();
    await expect(drawer).toBeVisible();

    await drawer.getByRole("link", { name: "Teams" }).click();
    await expect(page).toHaveURL(/\/create-teams$/);
    await expect(page.getByRole("heading", { name: "Teams" })).toBeVisible();
    await expect(drawer).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    // Reopen drawer on Teams and tap the currently active route.
    await toggle.click();
    await expect(drawer).toBeVisible();

    await drawer.getByRole("link", { name: "Teams" }).click();
    await expect(page).toHaveURL(/\/create-teams$/);
    await expect(drawer).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("heading", { name: "Teams" })).toBeVisible();
  });
});
