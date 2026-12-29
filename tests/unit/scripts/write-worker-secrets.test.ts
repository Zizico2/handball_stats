import { expect, test } from "vitest";
import { workerSecrets } from "../../../scripts/write-worker-secrets";

test("secrets require Clerk and omit blank OpenAI credentials", () => {
  expect(() => workerSecrets("  ", "key")).toThrow("Missing CLERK_SECRET_KEY");
  for (const key of [undefined, "", "  "])
    expect(workerSecrets(" clerk ", key)).toEqual({
      CLERK_SECRET_KEY: "clerk",
    });
  expect(workerSecrets("clerk", " key ")).toEqual({
    CLERK_SECRET_KEY: "clerk",
    OPENAI_API_KEY: "key",
  });
});
