import type { Page } from "@playwright/test";

// BrowserContext.request also uses the configured headers. Strip the bypass
// header from third-party browser requests, including Clerk and its CDN.
export async function scopeProtection(page: Page) {
  const url = process.env.DEPLOYED_TEST_URL;
  if (!url || !process.env.VERCEL_AUTOMATION_BYPASS_SECRET) return;
  const origin = new URL(url).origin;
  await page.context().route("**/*", (route) => {
    const request = route.request();
    if (new URL(request.url()).origin === origin) return route.continue();
    const headers = request.headers();
    delete headers["x-vercel-protection-bypass"];
    return route.continue({ headers });
  });
}
