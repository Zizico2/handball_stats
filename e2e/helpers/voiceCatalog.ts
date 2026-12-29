import { isDeepStrictEqual } from "node:util";
import { type APIRequestContext, expect } from "@playwright/test";
import { voiceCatalogSchema } from "../../src/voice/catalog";

export async function assertVoiceCatalog(
  request: APIRequestContext,
  available: boolean,
) {
  const response = await request.get("/api/voice/providers");
  expect(response.status()).toBe(200);
  const catalog = await response.json();
  // Reject extra fields, including accidental credential disclosure, without printing their values.
  const parsed = voiceCatalogSchema.safeParse(catalog);
  expect(parsed.success).toBe(true);
  if (!parsed.success) return;
  expect(
    isDeepStrictEqual(parsed.data, catalog),
    "unexpected fields in voice catalog",
  ).toBe(true);
  expect(parsed.data).toEqual({
    providers: [{ id: "openai", label: "OpenAI", available }],
    matchers: [{ id: "luna", label: "Luna", available }],
  });
}
