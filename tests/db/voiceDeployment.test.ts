import { expect, test, vi } from "vitest";
import { createVoiceRoutes } from "@/server/api/routes/voice";
import { openAiKey } from "@/server/voice/readOpenAiKey";
import {
  consumeVoiceMinute,
  consumeVoiceQuota,
} from "@/server/voice/voiceQuota";
import { getTestDb } from "./db";

test("the configured server gates catalog and paid calls together", async () => {
  const bindings = { OPENAI_API_KEY: "fixture" };
  for (const [config, enabled] of [
    [bindings, true],
    [{ ...bindings, OPENAI_API_KEY: " " }, false],
    [{ ...bindings, OPENAI_API_KEY: undefined }, false],
    [{ ...bindings, OPENAI_API_KEY: "" }, false],
  ] as const) {
    const userId = crypto.randomUUID();
    const provider = vi.fn(async () =>
      Response.json({
        text: "7 goal",
        status: "completed",
        output: [
          {
            type: "message",
            role: "assistant",
            status: "completed",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  understood: true,
                  eventType: "shot",
                  player: 7,
                  outcome: "goal",
                  situation: "openPlay",
                  zone: "pivot",
                  aim: null,
                  servedBy: null,
                  playerIn: null,
                  reason: "",
                  notes: [],
                }),
              },
            ],
          },
        ],
      }),
    );
    const app = createVoiceRoutes({
      readOpenAiKey: async () => openAiKey(config),
      allowRequest: async (key) =>
        consumeVoiceMinute(getTestDb(), key, { limit: 2, nowMs: 0 }),
      consumeQuota: (key) => consumeVoiceQuota(getTestDb(), key),
      transcriptionFetch: provider,
      matchFetch: provider,
    });
    const catalog = await app.request("/providers", {}, { userId });
    expect(await catalog.json()).toMatchObject({
      providers: [{ available: enabled }],
      matchers: [{ available: enabled }],
    });
    const audio = new FormData();
    audio.set("provider", "openai");
    audio.set("file", new File(["clip"], "voice.wav", { type: "audio/wav" }));
    const transcribed = await app.request(
      "/transcribe",
      { method: "POST", body: audio },
      { userId },
    );
    const match = await app.request(
      "/match",
      {
        method: "POST",
        body: JSON.stringify({
          matcher: "luna",
          transcript: "7 goal",
          context: { players: [{ number: 7, name: "Alex" }] },
        }),
      },
      { userId },
    );
    expect(transcribed.status).toBe(enabled ? 200 : 503);
    expect(match.status).toBe(enabled ? 200 : 503);
    if (enabled)
      expect(await match.json()).toMatchObject({
        ok: true,
        draft: { eventType: "shot", player: 7, event: { outcome: "goal" } },
      });
    expect(provider).toHaveBeenCalledTimes(enabled ? 2 : 0);
    const limited = await app.request(
      "/match",
      {
        method: "POST",
        body: JSON.stringify({
          matcher: "luna",
          transcript: "7 goal",
          context: { players: [{ number: 7, name: "Alex" }] },
        }),
      },
      { userId },
    );
    expect(limited.status).toBe(enabled ? 429 : 503);
  }
});
