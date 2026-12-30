import "dotenv/config";
import { randomUUID } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const prod = process.env.E2E_PRODUCTION === "1";
const port = prod ? 3472 : 3471;
const baseURL = `http://localhost:${port}`;
const storageState = prod
  ? "playwright/.auth/production.json"
  : "playwright/.auth/user.json";
const dependencies = ["setup"];
process.env.E2E_RESET_TOKEN ||= randomUUID();
const desktop = { ...devices["Desktop Chrome"], storageState };
export default defineConfig({
  testDir: "tests",
  outputDir: prod ? "test-results-production" : "test-results",
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL, trace: "retain-on-failure", actionTimeout: 7000 },
  webServer: {
    command: `node --import tsx scripts/test-server.ts ${port}`,
    url: baseURL,
    timeout: 180000,
    env: {
      NEXT_DIST_DIR: prod ? "build/production" : "build/e2e",
      OPENAI_API_KEY: "",
      EXPOSE_TESTING_API: prod ? "1" : "0",
    },
  },
  projects: [
    { name: "setup", testMatch: /e2e\/auth.setup.ts/ },
    ...(prod
      ? [
          {
            name: "production",
            dependencies,
            testMatch: /production\/.*spec.ts/,
            use: desktop,
          },
        ]
      : [
          ...["desktop", "pixel"].map((name) => ({
            name,
            dependencies,
            testMatch: /e2e\/.*spec.ts/,
            testIgnore: /voice-input|review.spec/,
            use:
              name === "pixel"
                ? { ...devices["Pixel 7"], storageState }
                : desktop,
          })),
          {
            name: "microphone",
            dependencies,
            testMatch: /voice-input.spec.ts/,
            use: {
              ...desktop,
              launchOptions: {
                args: [
                  "--use-fake-device-for-media-stream",
                  "--use-fake-ui-for-media-stream",
                  `--use-file-for-fake-audio-capture=${process.cwd()}/tests/fixtures/seven-goal.wav`,
                ],
              },
            },
          },
          {
            name: "visual",
            dependencies,
            testMatch: /review.spec.ts/,
            use: desktop,
          },
        ]),
  ],
});
