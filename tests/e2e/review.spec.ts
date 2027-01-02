import { expect, test } from "@playwright/test";
import { testClientId } from "@/testing/clientId";
import { refreshE2eSession } from "./e2eAuth";
import { E2E_TEAM_ID, resetE2eData } from "./seedE2eData";

for (const width of [1366, 390, 360])
  test(`match ${width}`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: width === 1366 ? 900 : 844 });
    page.on("pageerror", (e) => console.log(e.message.slice(0, 200)));
    const api = await refreshE2eSession(page);
    await resetE2eData(api);
    const names = [
      "Leonor Fernandes",
      "Matilde Gonçalves",
      "Ana Rita Marques",
      "Catarina Sousa",
      "Rita de Almeida",
      "Joana Rocha",
      "Madalena Carvalho",
      "Maria do Carmo",
      "Beatriz Nascimento",
      "Teresa Nunes",
      "Raquel Oliveira",
      "Inês Figueiredo",
      "Marta Reis",
      "Carolina Santos",
    ];
    await expect(
      await api.post("/api/collections/teams", {
        data: [{ id: E2E_TEAM_ID, name: "Clube de Andebol de Lisboa" }],
      }),
    ).toBeOK();
    await expect(
      await api.post("/api/collections/team-players", {
        data: names.map((name, i) => ({
          name,
          id: testClientId(i + 10),
          number: i + 1,
          teamId: E2E_TEAM_ID,
          isGoalkeeper: i === 0 || i === 11,
        })),
      }),
    ).toBeOK();
    const shot = async (name: string) => {
      await page.waitForTimeout(470);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: `test-results/screens/${width}/${name}.png`,
        animations: "disabled",
      });
    };
    const click = async (name: string | RegExp) =>
      page
        .getByRole("button", { name, exact: typeof name === "string" })
        .click();
    for (const path of ["/", "/create-teams", "/new-game"]) {
      await page.goto(path);
      await page
        .getByText(/Clube de Andebol|Start a|Start game|New Game/i)
        .first()
        .waitFor({ timeout: 5000 });
      await shot(path.slice(1) || "home");
      if (path === "/create-teams") {
        for (const label of ["Create Team", "Add Player", "Add pair"]) {
          await click(label);
          await shot(label);
          await click("Close");
        }
        await click("Team options");
        await page.getByRole("menuitem", { name: "Delete team" }).click();
        await shot("delete-team");
        await click("Cancel");
      }
    }
    await click("Start Game");
    await page.getByText("Set Starting Lineup").waitFor({ timeout: 6000 });
    await shot("ready");
    await click("Set Starting Lineup");
    await shot("lineup");
    for (let i = 0; i < 7; i++) await click(`#${i + 1} ${names[i]}`);
    await shot("selected");
    await click("Save Lineup");
    await click("Start first half");
    await page
      .getByRole("button", { name: "Pause", exact: true })
      .waitFor({ timeout: 6000 });
    await shot("match");
    const settings = await page
      .getByRole("button", { name: "Voice settings" })
      .boundingBox();
    expect(settings?.width).toBeGreaterThanOrEqual(44);
    expect(settings?.height).toBeGreaterThanOrEqual(44);
    if (width < 900) {
      const log = page.getByRole("region", { name: "Match events" });
      await expect(log).toHaveCSS("overflow-y", /auto|scroll/);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollHeight <= innerHeight,
        ),
      ).toBe(true);
      expect(
        await log.evaluate(
          (el) =>
            Array.from(el.querySelectorAll("*")).filter(
              (child) =>
                ["scroll", "auto"].includes(
                  getComputedStyle(child).overflowY,
                ) && child.scrollHeight > child.clientHeight,
            ).length,
        ),
      ).toBe(0);
    }
    await click("Attack");
    await shot("attack");
    await click("Shot");
    await shot("players");
    for (const [index, name] of names.entries()) {
      const button = page.getByRole("button", {
        name: `#${index + 1} ${name}`,
        exact: true,
      });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(56);
    }
    await click(`#1 ${names[0]}`);
    await shot("position");
    await click(/pivot/i);
    await shot("target");
    for (const zone of [
      "Top left",
      "Top center",
      "Top right",
      "Missed",
      "Blocked",
      "Post",
    ]) {
      const button = page.getByRole("button", { name: zone, exact: true });
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(56);
    }
    await click("Top left");
    await shot("goal");
    await click("Goal");
    await shot("recorded");
    await page.getByRole("button", { name: /Edit #1 Leonor/ }).click();
    await shot("edit-shot");
    await click("Close");
    await click("Pause");
    await shot("pause");
    await click("Resume");
    for (const name of [
      "Defense",
      "Sanction",
      "Substitution",
      "Voice settings",
    ]) {
      await click(name);
      await shot(name);
      if (name === "Substitution") {
        await click(/Pick players manually/);
        await shot("leaving");
        await click(`#1 ${names[0]}`);
        await shot("entering");
      }
      if (name === "Sanction") {
        await click("2 Minute Suspension");
        await shot("offender");
        await click(`#1 ${names[0]}`);
        await shot("serving");
      }
      if (name === "Defense") {
        await click("Interception");
        await shot("defender");
      }
      await click("Close");
    }
    await click("Start halftime");
    await page
      .getByRole("alertdialog", { name: "Start halftime?" })
      .getByRole("button", { name: "Start halftime", exact: true })
      .click();
    await shot("halftime");
    await click("Set Starting Lineup");
    await shot("second-lineup");
    await click("Save Lineup");
    await click("Start second half");
    await shot("second");
    await click("Match controls");
    await shot("menu");
    await page.getByRole("menuitem", { name: "End match" }).click();
    await shot("end");
    await click("End match");
    await page.waitForURL(/past-games\//, { timeout: 5000 });
    await shot("detail");
    const download = page.waitForEvent("download");
    await click(/Export event log CSV/);
    expect((await download).suggestedFilename()).toMatch(/csv$/);
    await page.goto("/past-games");
    await shot("history");
  });
test("signed out entry", async ({ browser, baseURL }) => {
  const page = await browser.newPage({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  for (const width of [1366, 390, 360]) {
    await page.setViewportSize({ width, height: width === 1366 ? 900 : 844 });
    await page.screenshot({
      path: `test-results/screens/${width}/signed-out.png`,
    });
  }
  await page.close();
});
