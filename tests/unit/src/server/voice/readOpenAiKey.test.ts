import { expect, test } from "vitest";
import { workerOpenAiKey } from "@/server/voice/readOpenAiKey";

test("inherited secrets require explicit enablement on the uploaded version", () => {
  for (const flag of [undefined, "false", "", "1", "TRUE"])
    expect(
      workerOpenAiKey({ OPENAI_ENABLED: flag, OPENAI_API_KEY: "inherited" }),
    ).toBeUndefined();
  expect(
    workerOpenAiKey({ OPENAI_ENABLED: "true", OPENAI_API_KEY: " key " }),
  ).toBe("key");
  for (const key of [undefined, "", "  "])
    expect(
      workerOpenAiKey({ OPENAI_ENABLED: "true", OPENAI_API_KEY: key }),
    ).toBeUndefined();
});
