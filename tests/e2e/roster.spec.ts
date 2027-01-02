import { expect, test } from "./fixtures";

test("prepare a roster, correct an entry and recover an archived player", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/create-teams");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const row = (name: string) =>
    page.getByRole("listitem").filter({ hasText: name });
  await button("Paste roster").click();
  await page
    .getByLabel("One player per line")
    .fill("3 Joana Rocha\n7 Duplicate\n4, Ana Rita\n#4 Duplicate\nWrong");
  await expect(page.getByText(/Repeated number/)).toBeVisible();
  await expect(page.getByText(/Already on roster/)).toBeVisible();
  await button("Import 2 players").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(row("Ana Rita")).toBeVisible();
  await button("Add Player").click();
  const name = page.getByLabel("Player Name");
  const number = page.getByLabel("Player Number");
  await name.fill("Rita");
  await number.fill("2");
  await page.getByLabel("Goalkeeper").check();
  await button("Save & add another").click();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("");
  await expect(page.getByLabel("Goalkeeper")).not.toBeChecked();
  await name.fill("Kelly");
  await number.fill("5");
  await button("Save & close").click();
  await expect(row("#2")).toContainText("GK");
  await expect(row("Kelly")).not.toContainText("GK");
  await row("Kelly").getByRole("button", { name: "Edit" }).click();
  await name.fill("Kelly Jones");
  await number.fill("7");
  await expect(button("Save changes")).toBeDisabled();
  await number.fill("6");
  await button("Save changes").click();
  await expect(row("Kelly Jones")).toContainText("#6");
  const remove = () =>
    row("Kelly Jones").getByRole("button", { name: "Remove" }).click();
  await remove();
  await button("Undo").click();
  await expect(row("Kelly Jones")).toBeVisible();
  await remove();
  await expect(button("Undo")).toBeVisible();
  await page.reload();
  await button("Paste roster").click();
  await page.getByLabel("One player per line").fill("6 Leonor");
  await button("Import 1 player").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(row("Leonor")).toBeVisible();
  await button("Team options").click();
  await page.getByRole("menuitem", { name: "Removed players" }).click();
  await button("Restore").click();
  await expect(button("Restore player")).toBeDisabled();
  await number.fill("9");
  await button("Restore player").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("No removed players.")).toBeVisible();
  await expect(row("Kelly Jones")).toContainText("#9");
  await button("Add pair").click();
  await page.getByRole("combobox", { name: "Player A" }).click();
  await expect(page.getByRole("option").first()).toContainText("#2 Rita");
});
