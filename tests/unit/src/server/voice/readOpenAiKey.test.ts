import { expect, test } from "vitest";
import { openAiKey } from "@/server/voice/readOpenAiKey";

test("only nonblank keys enable voice", () => {
  expect(openAiKey({ OPENAI_API_KEY: " key " })).toBe("key");
  for (const key of [undefined, "", "  "])
    expect(openAiKey({ OPENAI_API_KEY: key })).toBeUndefined();
});
