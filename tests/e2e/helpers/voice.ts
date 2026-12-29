import type { Page } from "@playwright/test";
import { test as base, expect } from "../fixtures";
export const phrase = "7 goal left wing top left";
export const test = base.extend<{ voiceEnvironment: undefined }>({
  voiceEnvironment: [
    async ({ page }, use) => {
      await page.route("**/api/voice/providers", (route) =>
        route.fulfill({
          json: {
            providers: [{ id: "openai", label: "OpenAI", available: true }],
            matchers: [{ id: "luna", label: "Luna", available: true }],
          },
        }),
      );
      // Exercise the real browser speech adapter without calling a speech service.
      await page.addInitScript((text) => {
        class Recognition {
          lang = "";
          onstart?: () => void;
          onresult?: (event: unknown) => void;
          onend?: () => void;
          start() {
            this.onstart?.();
            document.documentElement.dataset.recognitionLanguage = this.lang;
            this.onresult?.({
              results: [
                {
                  0: {
                    transcript:
                      document.documentElement.dataset.command ?? text,
                  },
                  isFinal: true,
                },
              ],
            });
            this.onend?.();
          }
          stop() {
            this.onend?.();
          }
          abort() {}
        }
        Object.defineProperty(window, "SpeechRecognition", {
          value: Recognition,
          configurable: true,
        });
      }, phrase);

      const unexpected: string[] = [];
      await page.route("**/api/voice/{match,transcribe}", async (route) => {
        unexpected.push(new URL(route.request().url()).pathname);
        await route.abort();
      });
      await use(undefined);
      expect(unexpected, "Unexpected remote voice calls").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };
export async function openVoiceSettings(page: Page) {
  await page.getByRole("button", { name: "Voice settings" }).click();
}
export async function selectVoiceOptions(
  page: Page,
  speech: "OpenAI" | "Browser speech",
  matcher: "Rules" | "Luna",
) {
  await openVoiceSettings(page);
  for (const name of [speech, matcher])
    await page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(voice(page)).toBeEnabled();
}
export const voice = (page: Page) =>
  page.getByRole("button", { name: "Voice event", exact: true });
export const save = (page: Page) =>
  page.getByRole("button", { name: "Save event" });
export async function setCommand(page: Page, command: string) {
  await page.evaluate((value) => {
    document.documentElement.dataset.command = value;
  }, command);
}
export async function speak(page: Page, command: string) {
  await setCommand(page, command);
  await expect(voice(page)).toBeEnabled();
  await voice(page).press("Enter");
}
