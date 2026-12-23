import { expect, test } from "@playwright/test";
import { refreshE2eSession } from "./e2eAuth";
import { assertVoiceCatalog } from "./helpers/voiceCatalog";

const match = {
  matcher: "luna",
  transcript: "7 goal",
  context: { players: [{ number: 7, name: "Alex" }] },
};
const upload = {
  provider: "openai",
  file: {
    name: "clip.webm",
    mimeType: "audio/webm",
    buffer: Buffer.from("fake"),
  },
};

test("voice endpoints require authentication", async ({
  playwright,
  baseURL,
}) => {
  const anonymous = await playwright.request.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  try {
    expect((await anonymous.get("/api/voice/providers")).status()).toBe(401);
    expect(
      (await anonymous.post("/api/voice/match", { data: match })).status(),
    ).toBe(401);
    expect(
      (
        await anonymous.post("/api/voice/transcribe", { multipart: upload })
      ).status(),
    ).toBe(401);
  } finally {
    await anonymous.dispose();
  }
});
test("the authenticated Worker validates requests before paid work", async ({
  page,
}) => {
  const request = await refreshE2eSession(page);
  const unknown = await request.post("/api/voice/match", {
    data: { ...match, matcher: "rules" },
  });
  expect(unknown.status()).toBe(400);
  expect(await unknown.json()).toEqual({ error: "Unknown matcher" });
  expect(
    (
      await request.post("/api/voice/match", {
        data: { ...match, context: { players: null } },
      })
    ).status(),
  ).toBe(400);
  const oversized = await request.post("/api/voice/match", {
    data: { ...match, transcript: "x".repeat(32768) },
  });
  expect(oversized.status()).toBe(413);
  expect(await oversized.json()).toEqual({
    error: "Match request is too large",
  });
  expect(
    (
      await request.post("/api/voice/transcribe", {
        multipart: { ...upload, provider: "local" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/voice/transcribe", {
        multipart: {
          ...upload,
          file: { ...upload.file, name: "bad.txt", mimeType: "text/plain" },
        },
      })
    ).status(),
  ).toBe(415);
});
test("the disabled local Worker refuses valid paid operations", async ({
  page,
}) => {
  test.skip(
    process.env.E2E_CLOUDFLARE_LOCAL !== "1",
    "Only exercise paid routes on the isolated Worker",
  );
  const request = await refreshE2eSession(page);
  await assertVoiceCatalog(request, false);
  expect(
    (await request.post("/api/voice/match", { data: match })).status(),
  ).toBe(503);
  expect(
    (
      await request.post("/api/voice/transcribe", { multipart: upload })
    ).status(),
  ).toBe(503);
});
