import { env } from "cloudflare:test";
import { expect, test, vi } from "vitest";
import { createVoiceRoutes } from "@/server/api/routes/voice";
import { workerOpenAiKey } from "@/server/voice/readOpenAiKey";
import { consumeVoiceQuota } from "@/server/voice/voiceQuota";
import { getTestDb } from "./db";

test("the configured Worker gates catalog and paid calls together", async () => {
  const bindings = {
    OPENAI_ENABLED: env.OPENAI_ENABLED,
    OPENAI_API_KEY: env.OPENAI_API_KEY,
  };
  for (const [config, enabled] of [
    [bindings, true],
    [{ ...bindings, OPENAI_ENABLED: "false" }, false],
    [{ ...bindings, OPENAI_API_KEY: undefined }, false],
    [{ ...bindings, OPENAI_ENABLED: undefined }, false],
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
                  goal: true,
                  direction: "OnTarget",
                  position: "pivot",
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
      readOpenAiKey: async () => workerOpenAiKey(config),
      allowRequest: async (key) =>
        (await env.VOICE_LIMIT.limit({ key })).success,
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
        draft: { eventType: "shot", player: 7, event: { goal: true } },
      });
    expect(provider).toHaveBeenCalledTimes(enabled ? 2 : 0);
    const limited = await app.request(
      "/match",
      { method: "POST", body: "{}" },
      { userId },
    );
    expect(limited.status).toBe(429);
  }
});
