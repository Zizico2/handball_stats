import { expect, test } from "@playwright/test";
import { refreshE2eSession } from "../e2e/e2eAuth";
import { assertVoiceCatalog } from "../e2e/helpers/voiceCatalog";
import { scopeProtection } from "./protection";

const hasAuth = Boolean(process.env.CLERK_SECRET_KEY);

test.describe("human preview smoke", () => {
  test.skip(!hasAuth, "Requires CLERK_SECRET_KEY for Clerk testing helpers.");

  test("authenticated pages, database, and static assets are available", async ({
    page,
  }) => {
    await scopeProtection(page);
    const request = await refreshE2eSession(page);

    await expect(page.getByRole("link", { name: "Past Games" })).toBeVisible();

    const expected = process.env.EXPECT_PAID_VOICE;
    if (process.env.CI || expected !== undefined) {
      expect(["true", "false"]).toContain(expected);
      await assertVoiceCatalog(request, expected === "true");
    }
    const teams = await request.get("/api/collections/teams");
    expect(teams.status()).toBe(200);
    expect(Array.isArray(await teams.json())).toBe(true);

    const staticAssetPath = await page
      .locator('script[src^="/_next/static/"]')
      .first()
      .getAttribute("src");
    expect(staticAssetPath).toBeTruthy();
    const staticAsset = await request.get(staticAssetPath as string);
    expect(staticAsset.status()).toBe(200);

    await page.goto("/past-games");
    await expect(
      page.getByRole("heading", { name: "Past Games", exact: true }),
    ).toBeVisible();
  });
});
