import "dotenv/config";
import { defineConfig } from "@playwright/test";

const baseURL = process.env.DEPLOYED_TEST_URL;
if (!baseURL) throw Error("DEPLOYED_TEST_URL is required");
const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
if (!process.env.CLERK_SECRET_KEY)
  throw Error(
    "Set Clerk credentials for the authenticated deployment smoke test",
  );
export default defineConfig({
  testDir: "tests",
  workers: 1,
  use: {
    baseURL,
    trace: "retain-on-failure",
    extraHTTPHeaders: secret ? { "x-vercel-protection-bypass": secret } : {},
  },
  projects: [
    { name: "setup", testMatch: /e2e\/auth.setup.ts/ },
    {
      name: "deployed",
      dependencies: ["setup"],
      testMatch: /deployed\/.*spec.ts/,
      use: { storageState: "playwright/.auth/user.json" },
    },
  ],
});
