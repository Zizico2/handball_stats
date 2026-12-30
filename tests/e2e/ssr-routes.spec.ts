import { expect, test } from "./fixtures";
import { E2E_GAME_ID } from "./seedE2eData";

const authenticatedRoutes = [
  { path: "/", marker: 'data-testid="home-hub"' },
  { path: "/create-teams", marker: "E2E Home" },
  { path: "/new-game", marker: "New Game" },
  { path: "/active-game", marker: "No active game. Choose a home team first." },
  { path: "/past-games", marker: "E2E Home" },
  { path: `/past-games/${E2E_GAME_ID}`, marker: "E2E Home" },
] as const;

test.describe("authenticated route SSR", () => {
  for (const { path, marker } of authenticatedRoutes) {
    test(`${path} renders route content in the initial HTML`, async ({
      page,
    }) => {
      const response = await page.request.get(path, {
        headers: { Accept: "text/html" },
      });

      expect(response.ok()).toBe(true);
      expect(await response.text()).toContain(marker);
      const hydration: string[] = [];
      page.on("console", (m) => {
        if (/hydration|did not match|server rendered HTML/i.test(m.text()))
          hydration.push(m.text());
      });
      page.on("pageerror", (error) => hydration.push(error.message));
      await page.goto(path);
      await expect(
        page.getByRole("navigation", { name: "Arcazzi" }),
      ).toBeVisible();
      await page.waitForLoadState("load");
      expect(hydration).toEqual([]);
    });
  }
});
