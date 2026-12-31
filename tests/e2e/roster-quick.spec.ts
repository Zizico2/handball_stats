import { testClientId } from "@/testing/clientId";
import { expect, test } from "./fixtures";
import {
  ensureBenchPlayer,
  startGameWithLineupAndFirstHalf,
} from "./helpers/activeGame";
import { E2E_TEAM_ID } from "./seedE2eData";

test("quick pair shows the direction of play and reverses after a substitution", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 360, height: 740 });
  await startGameWithLineupAndFirstHalf(page);
  await ensureBenchPlayer(page.request);
  await expect(
    await page.request.post("/api/collections/quick-sub-pairs", {
      data: [
        {
          id: testClientId(50),
          teamId: E2E_TEAM_ID,
          playerAId: testClientId(13),
          playerBId: testClientId(11),
        },
      ],
    }),
  ).toBeOK();
  await page.reload();
  const sub = page.getByRole("button", { name: "Substitution", exact: true });
  await expect(async () => {
    await sub.click();
    await expect(page.getByText("Quick Substitutions")).toBeVisible({
      timeout: 2000,
    });
  }).toPass({ timeout: 15000 });
  const swap = page.getByRole("button", { name: /#7 out → #9 in/ });
  await expect(swap).toHaveText("#7 out → #9 in");
  await swap.click();
  await expect(
    page.locator("[data-player]", { hasText: "#9 Casey" }),
  ).toBeVisible();
  await sub.click();
  await expect(
    page.getByRole("button", { name: /#9 out → #7 in/ }),
  ).toBeVisible();
});
