import { expect, test, vi } from "vitest";
import { matchVoiceEvent, preferredMatcher } from "@/voice/eventMatcher";

const roster = {
  players: [{ number: 7, name: "Alex" }],
  activePlayerNumbers: [7],
};
test("Rules interprets a goal without a network request", async () => {
  const fetchImpl = vi.fn(async () => Response.json({}));
  const result = await matchVoiceEvent(
    "rules",
    "7 goal left wing top left",
    roster,
    undefined,
    fetchImpl,
  );
  expect(fetchImpl).not.toHaveBeenCalled();
  expect(result).toMatchObject({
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
});
test("remote matches preserve unknown and empty lineups and strip private fields", async () => {
  for (const activePlayerNumbers of [undefined, []]) {
    const context = {
      players: [{ ...roster.players[0], teamId: "private" }],
      activePlayerNumbers,
    };
    const rejection = { ok: false, reason: "Unclear" } as const;
    const result = await matchVoiceEvent(
      "luna",
      "sete golo",
      context,
      undefined,
      async (url, init) => {
        expect(url).toBe("/api/voice/match");
        expect(JSON.parse(init.body)).toStrictEqual({
          matcher: "luna",
          transcript: "sete golo",
          context: {
            players: roster.players,
            ...(activePlayerNumbers ? { activePlayerNumbers } : {}),
          },
        });
        return Response.json({ ...rejection, extra: true });
      },
    );
    expect(result).toStrictEqual(rejection);
  }
});
test("remote errors preserve the server message", async () => {
  await expect(
    matchVoiceEvent("luna", "goal", roster, undefined, async () =>
      Response.json({ error: "Try again" }, { status: 429 }),
    ),
  ).rejects.toThrow("Try again");
});
test("rejects malformed success, rejection and JSON responses", async () => {
  for (const response of [
    Response.json({
      ok: true,
      draft: { eventType: "shot" },
      summary: "goal",
      notes: [],
    }),
    Response.json({ ok: false, reason: 4 }),
    new Response("invalid"),
  ]) {
    await expect(
      matchVoiceEvent("luna", "goal", roster, undefined, async () => response),
    ).rejects.toThrow("Match failed");
  }
});
test("cancelling an in-flight match aborts the request", async () => {
  const controller = new AbortController();
  const match = matchVoiceEvent(
    "luna",
    "goal",
    roster,
    controller.signal,
    async (_, init) =>
      new Promise((_, reject) =>
        init.signal.addEventListener("abort", () => reject(init.signal.reason)),
      ),
  );
  controller.abort();
  await expect(match).rejects.toBe(controller.signal.reason);
});
for (const name of ["TimeoutError", "AbortError"]) {
  test(`preserves ${name} during body parsing`, async () => {
    const error = new DOMException("interrupted", name);
    await expect(
      matchVoiceEvent(
        "luna",
        "goal",
        roster,
        undefined,
        async () =>
          new Response(
            new ReadableStream({
              start(controller) {
                controller.error(error);
              },
            }),
          ),
      ),
    ).rejects.toBe(error);
  });
}
test("defaults to Luna and falls back to Rules for unavailable or retired matchers", () => {
  const catalog = [
    { id: "luna", available: true },
    { id: "other", available: false },
  ];
  expect(preferredMatcher(null, catalog)).toBe("luna");
  expect(preferredMatcher("rules", catalog)).toBe("rules");
  expect(preferredMatcher("retired", catalog)).toBe("rules");
  expect(preferredMatcher("other", catalog)).toBe("rules");
  expect(preferredMatcher("luna", [])).toBe("rules");
  expect(preferredMatcher(null, [{ id: "luna", available: false }])).toBe(
    "rules",
  );
});
