import { describe, expect, test, vi } from "vitest";
import { createVoiceRoutes } from "@/server/api/routes/voice";
import { matchVoiceEvent } from "@/voice/eventMatcher";

function testApp(deps: Parameters<typeof createVoiceRoutes>[0]) {
  const app = createVoiceRoutes({
    allowRequest: async () => true,
    consumeQuota: async () => true,
    ...deps,
  });
  return {
    request: (path: string, init?: RequestInit) =>
      app.request(path, init, { userId: "test-user" }),
  };
}
describe("voice routes", () => {
  test("reports OpenAI availability without exposing the key", async () => {
    const app = testApp({ readOpenAiKey: async () => "secret" });
    const response = await app.request("/providers");
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      providers: Array<{ id: string; label: string; available: boolean }>;
      matchers: Array<{ id: string; label: string; available: boolean }>;
    };
    expect(body).toEqual({
      providers: [{ id: "openai", label: "OpenAI", available: true }],
      matchers: [{ id: "luna", label: "Luna", available: true }],
    });
  });

  test("transcribes an uploaded clip through the injected provider", async () => {
    const app = testApp({
      readOpenAiKey: async () => "secret",
      transcriptionFetch: async () =>
        new Response(JSON.stringify({ text: "12 for 7" }), {
          status: 200,
        }),
    });
    const form = new FormData();
    form.set("provider", "openai");
    form.set(
      "file",
      new File(["abc"], "utterance.webm", { type: "audio/webm" }),
    );
    form.set("keywords", JSON.stringify(["Chris"]));
    const response = await app.request("/transcribe", {
      method: "POST",
      body: form,
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      provider: string;
      text: string;
    };
    expect(body).toEqual({
      provider: "openai",
      text: "12 for 7",
    });
  });

  test("rejects unsupported audio instead of passing it off as WebM", async () => {
    const app = testApp({ readOpenAiKey: async () => "secret" });
    const form = new FormData();
    form.set("provider", "openai");
    form.set(
      "file",
      new File(["abc"], "clip.unknown", { type: "audio/unknown" }),
    );
    expect(
      (await app.request("/transcribe", { method: "POST", body: form })).status,
    ).toBe(415);
  });

  test("refuses the local provider and missing audio", async () => {
    const app = testApp({ readOpenAiKey: async () => "secret" });
    const form = new FormData();
    form.set("provider", "local");
    const response = await app.request("/transcribe", {
      method: "POST",
      body: form,
    });
    expect(response.status).toBe(400);
    form.set("provider", "openai");
    const missing = await app.request("/transcribe", {
      method: "POST",
      body: form,
    });
    expect(missing.status).toBe(400);
    expect((await missing.json()) as { error: string }).toEqual({
      error: "Missing audio",
    });
  });

  test("rejects an unknown matcher and a luna call without a key", async () => {
    const app = testApp({ readOpenAiKey: async () => undefined });
    const unknown = await app.request("/match", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        matcher: "other",
        transcript: "7 goal",
        context: { players: [{ number: 7, name: "Alex" }] },
      }),
    });
    expect(unknown.status).toBe(400);

    const unconfigured = await app.request("/match", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        matcher: "luna",
        transcript: "sete golo",
        context: { players: [{ number: 7, name: "Alex" }] },
      }),
    });
    expect(unconfigured.status).toBe(503);
  });

  test("asks the selected model to match and validates the draft", async () => {
    const seen = { model: "" };
    const app = testApp({
      readOpenAiKey: async () => "secret",
      matchFetch: async (_input, init) => {
        seen.model = String(
          (JSON.parse(init.body) as { model?: string }).model,
        );
        return new Response(
          JSON.stringify({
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
                      reason: "",
                      eventType: "shot",
                      player: 7,
                      playerIn: null,
                      servedBy: null,
                      outcome: "goal",
                      situation: "openPlay",
                      zone: "leftWing",
                      aim: "TopLeft",
                      notes: [],
                    }),
                  },
                ],
              },
            ],
          }),
          { status: 200 },
        );
      },
    });
    const body = await matchVoiceEvent(
      "luna",
      "sete golo asa esquerda topo esquerdo",
      {
        players: [
          { number: 7, name: "Alex" },
          { number: 100, name: "a".repeat(81) },
        ],
        activePlayerNumbers: [7],
      },
      undefined,
      async (path, init) => app.request(path.replace("/api/voice", ""), init),
    );
    expect(seen.model).toBe("gpt-6-luna");
    expect(body).toMatchObject({
      ok: true,
      draft: {
        eventType: "shot",
        player: 7,
        event: {
          outcome: "goal",
          situation: "openPlay",
          zone: "leftWing",
          aim: "TopLeft",
        },
      },
    });
    expect(body).not.toHaveProperty("summary");
  });
});

test("paid routes share a per-user limit and catalog remains available", async () => {
  const keys: string[] = [];
  const paid = vi.fn(async () => Response.json({}));
  const app = createVoiceRoutes({
    readOpenAiKey: async () => "test",
    matchFetch: paid,
    transcriptionFetch: paid,
    allowRequest: async (key) => {
      keys.push(key);
      return false;
    },
  });
  const audio = new FormData();
  audio.set("provider", "openai");
  audio.set("file", new File(["abc"], "voice.wav", { type: "audio/wav" }));
  for (const [path, body] of [
    ["/transcribe", audio],
    [
      "/match",
      JSON.stringify({
        matcher: "luna",
        transcript: "7 goal",
        context: { players: [{ number: 7, name: "Alex" }] },
      }),
    ],
  ] as const) {
    const response = await app.request(
      path,
      { method: "POST", body },
      { userId: "test-user" },
    );
    expect(response.status).toBe(429);
  }
  expect(
    (await app.request("/providers", {}, { userId: "test-user" })).status,
  ).toBe(200);
  expect(paid).not.toHaveBeenCalled();
  expect(keys).toEqual(["test-user", "test-user"]);
});

test("the daily quota counts only valid paid calls and stops them when used up", async () => {
  const paid = vi.fn(async () => Response.json({}));
  const consumeQuota = vi.fn(async (_userId: string) => false);
  const app = testApp({
    readOpenAiKey: async () => "key",
    matchFetch: paid,
    transcriptionFetch: paid,
    consumeQuota,
  });
  expect(
    (await app.request("/match", { method: "POST", body: "{}" })).status,
  ).toBe(400);
  expect(consumeQuota).not.toHaveBeenCalled();
  const audio = new FormData();
  audio.set("provider", "openai");
  audio.set("file", new File(["abc"], "voice.wav", { type: "audio/wav" }));
  for (const [path, body] of [
    ["/transcribe", audio],
    [
      "/match",
      JSON.stringify({
        matcher: "luna",
        transcript: "7 goal",
        context: { players: [{ number: 7, name: "Alex" }] },
      }),
    ],
  ] as const)
    expect((await app.request(path, { method: "POST", body })).status).toBe(
      429,
    );
  expect(consumeQuota.mock.calls).toEqual([["test-user"], ["test-user"]]);
  expect(paid).not.toHaveBeenCalled();
});

test("remote matches time out with a retryable response", async () => {
  const app = testApp({
    readOpenAiKey: async () => "test",
    matchFetch: async (_url, init) => {
      expect(init.signal).toBeInstanceOf(AbortSignal);
      throw new DOMException("timeout", "TimeoutError");
    },
  });
  const response = await app.request("/match", {
    method: "POST",
    body: JSON.stringify({
      matcher: "luna",
      transcript: "7 goal",
      context: { players: [] },
    }),
  });
  expect(response.status).toBe(504);
});

test("an invalid provider extraction is a gateway error, not a rejected command", async () => {
  const app = testApp({
    readOpenAiKey: async () => "test",
    matchFetch: async () =>
      Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            role: "assistant",
            status: "completed",
            content: [{ type: "output_text", text: "{}" }],
          },
        ],
      }),
  });
  const response = await app.request("/match", {
    method: "POST",
    body: JSON.stringify({
      matcher: "luna",
      transcript: "7 goal",
      context: { players: [] },
    }),
  });
  expect(response.status).toBe(502);
  const body: unknown = await response.json();
  expect(body).toEqual({ error: "Match failed" });
});

test("validates transcript boundaries and roster before contacting the provider", async () => {
  const matchFetch = vi.fn(async () => Response.json({}, { status: 502 }));
  const app = testApp({ matchFetch, readOpenAiKey: async () => "key" });
  const player = { number: 7, name: "Alex" };
  const send = (transcript: string, players: unknown = [player]) =>
    app.request("/match", {
      method: "POST",
      body: JSON.stringify({
        matcher: "luna",
        transcript,
        context: { players },
      }),
    });
  for (const transcript of ["", "   ", "a".repeat(501)])
    expect((await send(transcript)).status).toBe(400);
  for (const players of [
    null,
    [player, player],
    [{ number: "7", name: "Alex" }],
  ])
    expect((await send("goal", players)).status).toBe(400);
  expect(matchFetch).not.toHaveBeenCalled();
  expect((await send("a".repeat(500))).status).toBe(502);
  expect(matchFetch).toHaveBeenCalledTimes(1);
});

test("enforces audio and multipart limits with JSON errors", async () => {
  const transcriptionFetch = vi.fn(async () => Response.json({ text: "goal" }));
  const app = testApp({ transcriptionFetch, readOpenAiKey: async () => "key" });
  for (const [size, status] of [
    [0, 400],
    [250000, 200],
    [250001, 413],
    [300000, 413],
  ] as const) {
    const form = new FormData();
    form.set("provider", "openai");
    form.set(
      "file",
      new File([new Uint8Array(size)], "clip.webm", { type: "audio/webm" }),
    );
    const response = await app.request("/transcribe", {
      method: "POST",
      body: form,
    });
    expect(response.status).toBe(status);
    if (status === 413)
      expect((await response.json()) as { error: string }).toEqual({
        error: "Audio clip is too large",
      });
  }
  expect(transcriptionFetch).toHaveBeenCalledTimes(1);
});
test("rejects oversized JSON before reading configuration", async () => {
  const readOpenAiKey = vi.fn(async () => "key");
  const response = await testApp({ readOpenAiKey }).request("/match", {
    method: "POST",
    body: "x".repeat(32769),
  });
  expect(response.status).toBe(413);
  expect((await response.json()) as { error: string }).toEqual({
    error: "Match request is too large",
  });
  expect(readOpenAiKey).not.toHaveBeenCalled();
});
for (const endpoint of ["match", "transcribe"]) {
  test(`client cancellation reaches upstream ${endpoint}`, async () => {
    const controller = new AbortController();
    const started = Promise.withResolvers<AbortSignal>();
    const upstream = async (
      _url: string,
      { signal }: { signal: AbortSignal },
    ) => {
      started.resolve(signal);
      return new Promise<Response>((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason)),
      );
    };
    const app = testApp({
      readOpenAiKey: async () => "key",
      matchFetch: upstream,
      transcriptionFetch: upstream,
    });
    const audio = new FormData();
    audio.set("provider", "openai");
    audio.set("file", new File(["abc"], "voice.wav", { type: "audio/wav" }));
    const request = app.request(`/${endpoint}`, {
      method: "POST",
      signal: controller.signal,
      body:
        endpoint === "match"
          ? JSON.stringify({
              matcher: "luna",
              transcript: "7 goal",
              context: { players: [{ number: 7, name: "Alex" }] },
            })
          : audio,
    });
    const signal = await started.promise;
    controller.abort();
    expect(signal.aborted).toBe(true);
    await request;
  });
}
test("rejects foreign active players before calling the matcher", async () => {
  const matchFetch = vi.fn(async () => Response.json({}));
  const res = await testApp({
    readOpenAiKey: async () => "key",
    matchFetch,
  }).request("/match", {
    method: "POST",
    body: JSON.stringify({
      matcher: "luna",
      transcript: "7 goal",
      context: { players: [], activePlayerNumbers: [7] },
    }),
  });
  expect(res.status).toBe(400);
  expect(matchFetch).not.toHaveBeenCalled();
});
