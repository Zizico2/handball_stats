import type { Locator, Page } from "@playwright/test";
import { playerEventSchema } from "@/datamodel";
import {
  ensureBenchPlayer,
  startGameWithLineupAndFirstHalf,
} from "./helpers/activeGame";
import {
  expect,
  openVoiceSettings,
  phrase,
  save,
  selectVoiceOptions,
  setCommand,
  speak,
  test,
  voice,
} from "./helpers/voice";

async function persistedEvents(page: Page) {
  const response = await page.request.get("/api/collections/player-events");
  expect(response.status()).toBe(200);
  return playerEventSchema.array().parse(await response.json());
}
async function expectParsedGoalReview(page: Page) {
  const review = page.getByRole("dialog", { name: "Voice event" });
  const card = review.getByTestId("voice-review-event");
  await expect(card.getByText("#7", { exact: true })).toBeVisible();
  await expect(card.getByText("Alex", { exact: true })).toBeVisible();
  await expect(card.getByText("Goal", { exact: true })).toBeVisible();
  await expect(card.getByText("Left wing", { exact: true })).toBeVisible();
  await expect(card.getByText("Top left", { exact: true })).toBeVisible();
  await expect(card.getByTestId("voice-goal-grid")).toHaveAttribute(
    "data-aim",
    "TopLeft",
  );
  await expect(review.getByText(/Heard/)).toHaveCount(0);
  await expect(review.getByText(phrase)).toHaveCount(0);
}
const playerEvents = "**/api/collections/player-events";

test.describe("voice event input", () => {
  test.skip(!process.env.CLERK_SECRET_KEY, "Requires Clerk testing helpers");
  test.setTimeout(60_000);

  for (const speech of ["Browser speech", "OpenAI"] as const) {
    for (const matcher of ["Rules", "Luna"] as const) {
      test(`${speech} with ${matcher} only sends the selected operations`, async ({
        page,
      }) => {
        const calls: string[] = [];
        if (speech === "OpenAI")
          await page.route("**/api/voice/transcribe", (route) => {
            calls.push("transcribe");
            return route.fulfill({
              json: { provider: "openai", text: phrase },
            });
          });
        if (matcher === "Luna")
          await page.route("**/api/voice/match", (route) => {
            calls.push("match");
            const { transcript, matcher } = route.request().postDataJSON();
            expect({ transcript, matcher }).toEqual({
              transcript: phrase,
              matcher: "luna",
            });
            return route.fulfill({
              json: { ok: false, reason: "Test rejection" },
            });
          });
        await startGameWithLineupAndFirstHalf(page);
        await selectVoiceOptions(page, speech, matcher);
        await openVoiceSettings(page);
        await expect(
          page.getByText(/OpenAI receives the audio and roster keywords/),
        ).toHaveCount(speech === "OpenAI" ? 1 : 0);
        await expect(
          page.getByText(/browser may use a remote service/),
        ).toHaveCount(speech === "Browser speech" ? 1 : 0);
        await expect(page.getByText(/Luna sends the transcript/)).toHaveCount(
          matcher === "Luna" ? 1 : 0,
        );
        await page.getByRole("button", { name: "Close", exact: true }).click();
        await voice(page).press("Enter");
        if (speech === "OpenAI") {
          await expectCountdownDecrease(page.getByTestId("voice-countdown"));
          await page
            .getByRole("button", { name: "Stop recording" })
            .press("Enter");
        }
        if (matcher === "Luna")
          await expect(page.getByText("Test rejection")).toBeVisible();
        else await expect(save(page)).toBeEnabled();
        expect(calls).toEqual([
          ...(speech === "OpenAI" ? ["transcribe"] : []),
          ...(matcher === "Luna" ? ["match"] : []),
        ]);
      });
    }
  }

  test("saved browser speech and Rules work while discovery is pending", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("arcazzi.voice.provider", "local");
      localStorage.setItem("arcazzi.voice.matcher", "rules");
    });
    const discovery = Promise.withResolvers<void>();
    await page.route("**/api/voice/providers", async (route) => {
      await discovery.promise;
      await route.fallback();
    });
    try {
      await startGameWithLineupAndFirstHalf(page);
      await openVoiceSettings(page);
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await expect(voice(page)).toBeEnabled();
      await voice(page).press("Enter");
      await expectParsedGoalReview(page);
      await page.getByRole("button", { name: "Discard" }).click();
    } finally {
      discovery.resolve();
    }
    await openVoiceSettings(page);
    await expect(
      page.getByRole("button", { name: "Luna", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Rules", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("an unavailable catalog falls back to browser speech and Rules", async ({
    page,
  }) => {
    await page.route("**/api/voice/providers", (route) =>
      route.fulfill({ status: 503 }),
    );
    await startGameWithLineupAndFirstHalf(page);
    await expect(voice(page)).toBeEnabled();
    await openVoiceSettings(page);
    await expect(
      page.getByRole("button", { name: "Rules", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await voice(page).press("Enter");
    await expect(page.locator("html")).toHaveAttribute(
      "data-recognition-language",
      await page.evaluate(() => navigator.language),
    );
    await expectParsedGoalReview(page);
  });

  test("a lost response reconciles the committed event without another write", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Rules");
    let writes = 0;
    await page.route(playerEvents, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      writes++;
      await route.fetch();
      await route.abort("failed");
    });

    await voice(page).click();
    await save(page).click();
    await expect(voice(page)).toBeEnabled({ timeout: 15000 });
    await expect(page.getByTestId("match-sync-failure")).toHaveCount(0);
    expect(writes).toBe(1);
    await page.reload();
    await expect(page.getByText(/top left/)).toHaveCount(1);
  });

  test("uses Luna by default and discards a reviewed event without a write", async ({
    page,
  }) => {
    let writes = 0;
    await page.route("**/api/voice/match", async (route) => {
      expect(route.request().postDataJSON()).toMatchObject({
        matcher: "luna",
        transcript: phrase,
        context: { activePlayerNumbers: expect.arrayContaining([7, 12]) },
      });
      await route.fulfill({
        json: {
          ok: true,
          summary: "Obsolete server label",
          notes: [],
          draft: {
            eventType: "shot",
            eventGroup: "attack",
            player: 7,
            event: {
              goal: true,
              position: "leftWing",
              direction: "OnTarget",
              aim: "TopLeft",
            },
          },
        },
      });
    });
    await startGameWithLineupAndFirstHalf(page);
    await openVoiceSettings(page);
    await expect(page.getByRole("button", { name: "Luna" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.route(playerEvents, (route) => {
      if (route.request().method() === "POST") writes++;
      return route.continue();
    });
    await page.getByRole("button", { name: "Browser speech" }).click();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await voice(page).click();
    await expect(page.getByText("Obsolete server label")).toHaveCount(0);
    await expectParsedGoalReview(page);
    for (const width of [1366, 390, 360]) {
      await page.setViewportSize({ width, height: width === 1366 ? 900 : 844 });
      await expect(save(page)).toBeVisible();
      await page.screenshot({
        path: `test-results/screens/${width}/voice-review.png`,
        animations: "disabled",
      });
    }
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(voice(page)).toBeEnabled();
    expect(writes).toBe(0);
  });

  test("Rules retry keeps one event ID and survives reload", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Rules");
    const ids: string[] = [];
    const times: number[] = [];
    await page.route(playerEvents, async (route) => {
      if (route.request().method() === "POST") {
        times.push(route.request().postDataJSON()[0].ellapsed_seconds);
        ids.push(route.request().postDataJSON()[0].id);
        if (ids.length === 1)
          return route.fulfill({ status: 500, json: { error: "offline" } });
      }
      await route.continue();
    });

    await voice(page).click();
    await expectParsedGoalReview(page);
    await save(page).click();
    await expect(page.getByTestId("match-sync-failure")).toBeVisible();
    const timer = page.getByRole("timer", { name: "Match clock" });
    await expect
      .poll(async () => {
        const [m, s] = ((await timer.textContent()) ?? "")
          .split(":")
          .map(Number);
        return m * 60 + s;
      })
      .toBeGreaterThanOrEqual(times[0] + 2);
    await page
      .getByTestId("match-sync-failure")
      .getByRole("button", { name: "Retry" })
      .click();
    await expect(voice(page)).toBeEnabled();
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[0]);
    await page.reload();
    expect(times).toEqual([times[0], times[0]]);
    expect(
      (await persistedEvents(page)).find((e) => e.id === ids[0]),
    ).toMatchObject({ ellapsed_seconds: times[0], half: "firstHalf" });
    await expect(page.getByText(/left wing/)).toHaveCount(1);
    await expect(page.getByText(/top left/)).toBeVisible();
    await expect(page.getByText(/Goal · left wing/)).toContainText("Goal");
    await page.getByRole("button", { name: "Voice settings" }).click();
    await expect(
      page.getByRole("button", { name: "Browser speech" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("button", { name: "Rules", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("automatically stops the fake microphone and uploads decodable speech", async ({
    page,
  }) => {
    await page.route("**/api/voice/transcribe", async (route) => {
      const request = route.request();
      const form = await new Response(
        new Uint8Array(request.postDataBuffer() ?? []),
        { headers: { "content-type": request.headers()["content-type"] } },
      ).formData();
      expect(form.get("provider")).toBe("openai");
      const audio = form.get("file");
      if (!audio || typeof audio === "string")
        throw new Error("Missing recording");
      expect(audio.type).toMatch(/^audio\/webm/);
      expect(audio.name).toBe("utterance.webm");
      expect(JSON.parse(String(form.get("keywords")))).toEqual(
        expect.arrayContaining(["Alex", "Blake", "goal"]),
      );
      const stats = await page.evaluate(
        async (encoded) => {
          const ctx = new AudioContext();
          try {
            const decoded = await ctx.decodeAudioData(
              Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).buffer,
            );
            return {
              duration: decoded.duration,
              audible: decoded
                .getChannelData(0)
                .some((sample) => Math.abs(sample) > 0.01),
            };
          } finally {
            await ctx.close();
          }
        },
        Buffer.from(await audio.arrayBuffer()).toString("base64"),
      );
      expect(stats.audible).toBe(true);
      expect(stats.duration).toBeGreaterThan(4);
      expect(stats.duration).toBeLessThan(6);
      await route.fulfill({ json: { provider: "openai", text: phrase } });
    });
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "OpenAI", "Rules");
    await voice(page).click();
    await expect(page.getByText(/Listening/)).toBeVisible();
    await expect(save(page)).toBeEnabled({ timeout: 15000 });
    await expectParsedGoalReview(page);
  });

  test("a secondary click is ignored and cancelling a recording never uploads it", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "OpenAI", "Rules");
    let uploads = 0;
    await page.route("**/api/voice/transcribe", (route) => {
      uploads++;
      return route.abort();
    });
    const attack = page.getByRole("button", { name: "Attack", exact: true });
    await voice(page).click({ button: "right" });
    await expect(voice(page)).toBeEnabled();
    await voice(page).click();
    await expect(attack).toBeDisabled();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(attack).toBeEnabled();
    await expect(voice(page)).toBeEnabled();
    await voice(page).evaluate((button) =>
      button.addEventListener(
        "pointerdown",
        (event) => {
          button.setAttribute(
            "data-test-pointer",
            String((event as PointerEvent).pointerId),
          );
        },
        { once: true },
      ),
    );
    await voice(page).hover();
    await page.mouse.down();
    const recording = page.locator("[data-test-pointer]");
    await recording.dispatchEvent("pointercancel", {
      pointerId: Number(await recording.getAttribute("data-test-pointer")),
    });
    await page.mouse.up();
    await expect(voice(page)).toBeEnabled();
    expect(uploads).toBe(0);
  });

  test("press and hold, two taps and keyboard control a single microphone session", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "OpenAI", "Rules");
    let uploads = 0;
    await page.route("**/api/voice/transcribe", (route) => {
      uploads++;
      return route.fulfill({ json: { text: phrase } });
    });
    // A finger that drifts while holding must not start a scroll.
    await expect(voice(page)).toHaveCSS("touch-action", "none");
    await voice(page).hover();
    await page.mouse.down();
    await expect(
      page.getByRole("button", { name: "Release to finish" }),
    ).toBeVisible();
    await expectCountdownDecrease(page.getByTestId("voice-countdown"));
    await page.mouse.move(1, 1);
    await page.mouse.up();
    await expect(page.getByText("Listening…")).toHaveCount(0, {
      timeout: 1500,
    });
    await expect(save(page)).toBeVisible();
    await page.getByRole("button", { name: "Discard" }).click();
    await voice(page).click();
    const stop = page.getByRole("button", { name: "Stop recording" });
    await expect(stop).toBeVisible();
    await expectCountdownDecrease(page.getByTestId("voice-countdown"));
    await stop.click();
    await expect(save(page)).toBeVisible();
    await page.getByRole("button", { name: "Discard" }).click();
    await voice(page).press("Enter");
    await expect(stop).toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(uploads).toBe(2);
  });

  test("empty speech can be retried and a late match is ignored after discard", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await openVoiceSettings(page);
    await page.getByRole("button", { name: "Browser speech" }).click();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await speak(page, "");
    await expect(page.getByText("No speech heard")).toBeVisible();
    const started = Promise.withResolvers<void>();
    const delivered = Promise.withResolvers<void>();
    const pending = Promise.withResolvers<void>();
    await page.route("**/api/voice/match", async (route) => {
      started.resolve();
      await pending.promise;
      await route.fulfill({ json: { ok: false, reason: "Late result" } });
      delivered.resolve();
    });
    await setCommand(page, phrase);
    await page.getByRole("button", { name: "Try again" }).click();
    await started.promise;
    await expect(page.getByText("Matching…")).toBeVisible();
    const aborted = page.waitForEvent("requestfailed", (request) =>
      request.url().endsWith("/api/voice/match"),
    );
    await page.getByRole("button", { name: "Discard" }).click();

    await openVoiceSettings(page);
    await page.getByRole("button", { name: "Rules", exact: true }).click();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await speak(page, phrase);
    await expect(save(page)).toBeEnabled();
    pending.resolve();
    await Promise.all([delivered.promise, aborted]);
    await expect(page.getByText("Late result")).toHaveCount(0);
    await expectParsedGoalReview(page);
  });

  test("review keeps capture time and warning cancellation keeps the draft", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Rules");

    const writes: { eventType: string; ellapsed_seconds: number }[] = [];
    await page.route(playerEvents, (route) => {
      if (route.request().method() === "POST")
        writes.push(route.request().postDataJSON()[0]);
      return route.continue();
    });
    await speak(page, "7 suspension");
    await save(page).click();
    await expect(voice(page)).toBeEnabled();
    const clock = page.getByRole("timer", {
      name: "Match clock",
      includeHidden: true,
    });
    const before = (await clock.textContent()) ?? "";
    await speak(page, phrase);
    await save(page).click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(save(page)).toBeVisible();
    expect(writes.map((item) => item.eventType)).toEqual([
      "twoMinuteSuspension",
    ]);
    const [minutes, seconds] = before.split(":").map(Number);
    const start = minutes * 60 + seconds;
    await expect
      .poll(async () => {
        const [m, s] = ((await clock.textContent()) ?? "")
          .split(":")
          .map(Number);
        return m * 60 + s;
      })
      .toBeGreaterThanOrEqual(start + 2);
    await save(page).click();
    await page.getByRole("button", { name: "Continue anyway" }).click();
    await expect(voice(page)).toBeEnabled();
    expect(writes[1].ellapsed_seconds).toBeGreaterThanOrEqual(start);
    expect(writes[1].ellapsed_seconds).toBeLessThanOrEqual(start + 1);
    await speak(page, phrase);
    await save(page).click();
    await page
      .getByRole("button", { name: "End suspension & continue" })
      .click();
    await expect(voice(page)).toBeEnabled();
    expect(writes.map((item) => item.eventType)).toEqual([
      "twoMinuteSuspension",
      "shot",
      "twoMinuteSuspensionEnded",
      "shot",
    ]);
    await page.reload();
    const persisted = (await persistedEvents(page)).filter(
      (e) => e.eventType !== "startingPlayer",
    );
    expect(persisted.map((e) => [e.eventType, e.ellapsed_seconds])).toEqual(
      writes.map((e) => [e.eventType, e.ellapsed_seconds]),
    );
    expect(persisted[2].ellapsed_seconds).toBe(persisted[3].ellapsed_seconds);
    expect(persisted[2].sequence).toBeLessThan(persisted[3].sequence ?? 0);
  });

  test("repeating a rejected phrase keeps the original match time", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Rules");
    const times: number[] = [];
    await page.route(playerEvents, (route) => {
      if (route.request().method() === "POST")
        times.push(route.request().postDataJSON()[0].ellapsed_seconds);
      return route.continue();
    });
    const clock = page.getByRole("timer", {
      name: "Match clock",
      includeHidden: true,
    });
    const elapsed = async () => {
      const [m, s] = ((await clock.textContent()) ?? "").split(":").map(Number);
      return m * 60 + s;
    };
    await speak(page, "unclear");
    const again = page.getByRole("button", { name: "Try again" });
    await expect(again).toBeVisible();
    const rejectedAt = await elapsed();
    await expect.poll(elapsed).toBeGreaterThanOrEqual(rejectedAt + 3);
    await setCommand(page, phrase);
    await again.click();
    await save(page).click();
    await expect(voice(page)).toBeEnabled();
    expect(times).toHaveLength(1);
    expect(times[0]).toBeLessThanOrEqual(rejectedAt);
  });

  test("speaking a suspension end clears the warning and keeps undo locked during capture", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Rules");

    await speak(page, "7 suspension");
    await save(page).click();
    const undo = page.getByRole("button", { name: /^Undo:/ });
    await expect(undo).toBeEnabled();
    await selectVoiceOptions(page, "OpenAI", "Rules");
    await voice(page).click();
    await expect(undo).toBeDisabled();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(undo).toBeEnabled();
    await selectVoiceOptions(page, "Browser speech", "Rules");
    await speak(page, "end suspension 7");
    await save(page).click();
    await speak(page, phrase);
    await save(page).click();
    await expect(voice(page)).toBeEnabled();
    await expect(page.getByText(/top left/)).toHaveCount(1);
  });

  test("a failed suspension end preserves the review and retries the original ID", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Rules");

    await speak(page, "7 suspension");
    await save(page).click();
    const ids: string[] = [];
    await page.route(playerEvents, (route) => {
      const request = route.request();
      if (
        request.method() === "POST" &&
        request.postDataJSON()[0].eventType === "twoMinuteSuspensionEnded"
      ) {
        ids.push(request.postDataJSON()[0].id);
        if (ids.length === 1)
          return route.fulfill({ status: 500, json: { error: "offline" } });
      }
      return route.continue();
    });
    await speak(page, phrase);
    await save(page).click();
    await page
      .getByRole("button", { name: "End suspension & continue" })
      .click();
    const review = page.getByRole("dialog", { name: "Voice event" });
    await expectParsedGoalReview(page);
    await review.getByRole("button", { name: "Retry" }).click();
    await expect(save(page)).toBeEnabled();
    await save(page).click();
    await expect(voice(page)).toBeEnabled();
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
    await expect(page.getByText(/top left/)).toHaveCount(1);
  });

  test("a voice substitution updates the lineup and bench players cannot serve", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Rules");

    await ensureBenchPlayer(page.request);
    await page.reload();
    await expect(voice(page)).toBeEnabled();
    await speak(page, "9 for 7");
    await save(page).click();
    await expect(
      page.locator("[data-player]", { hasText: "#9 Casey" }),
    ).toBeVisible();
    await speak(page, "12 suspension served by 7");
    await expect(
      page.getByText("Name an on-court player to serve the suspension"),
    ).toBeVisible();
    await expect(save(page)).toHaveCount(0);
  });

  test("permission delay leaves a full recording window", async ({ page }) => {
    await page.addInitScript(() => {
      const original = navigator.mediaDevices.getUserMedia.bind(
        navigator.mediaDevices,
      );
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        await new Promise((resolve) => setTimeout(resolve, 5500));
        return original(constraints);
      };
    });
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "OpenAI", "Rules");
    await voice(page).click();
    await expect(page.getByText("Waiting for microphone…")).toBeVisible();
    await expect(page.getByTestId("voice-countdown")).toHaveCount(0);
    await expect(page.getByTestId("voice-countdown")).toHaveText("5s", {
      timeout: 12000,
    });
    await expectCountdownDecrease(page.getByTestId("voice-countdown"));
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(voice(page)).toBeEnabled();
  });

  test("halftime aborts in-flight transcription before matching", async ({
    page,
  }) => {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const delivered = Promise.withResolvers<void>();
    await page.route("**/api/voice/transcribe", async (route) => {
      started.resolve();
      await release.promise;
      await route.fulfill({ json: { text: phrase } });
      delivered.resolve();
    });
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "OpenAI", "Luna");
    await voice(page).click();
    await expectCountdownDecrease(page.getByTestId("voice-countdown"));
    await page.getByRole("button", { name: "Stop recording" }).click();
    await started.promise;
    await page
      .getByRole("button", { name: "Start halftime", exact: true })
      .click();
    await expect(voice(page)).toBeDisabled();
    await expect(page.getByText("Transcribing…")).toHaveCount(0);
    release.resolve();
    await delivered.promise;
    await expect(save(page)).toHaveCount(0);
  });

  test("suspension end survives failed shot save, retry and undo", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Rules");
    await speak(page, "7 suspension");
    await save(page).click();
    await expect(voice(page)).toBeEnabled();
    let failed = false;
    await page.route(playerEvents, (route) => {
      const req = route.request();
      if (
        !failed &&
        req.method() === "POST" &&
        req.postDataJSON()[0].eventType === "shot"
      ) {
        failed = true;
        return route.fulfill({ status: 500, json: { error: "offline" } });
      }
      return route.continue();
    });
    await speak(page, phrase);
    await save(page).click();
    await page
      .getByRole("button", { name: "End suspension & continue" })
      .click();
    const events = async () =>
      (await persistedEvents(page))
        .filter((e) => e.eventType !== "startingPlayer")
        .map((e) => e.eventType);
    const retry = page
      .getByTestId("match-sync-failure")
      .getByRole("button", { name: "Retry" });
    await expect(retry).toBeVisible();
    const ended = ["twoMinuteSuspension", "twoMinuteSuspensionEnded"];
    expect(await events()).toEqual(ended);
    await retry.click();
    await expect(voice(page)).toBeEnabled();
    expect(await events()).toEqual([...ended, "shot"]);
    await page.getByRole("button", { name: /^Undo:/ }).click();
    await page.getByRole("button", { name: "Undo event", exact: true }).click();
    await expect.poll(events).toEqual(ended);
  });
  test("multiple active suspensions require an explicit choice before resuming", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Rules");
    await speak(page, "7 suspension");
    await save(page).click();
    await speak(page, "12 suspension served by 7");
    await save(page).click();
    await speak(page, "end suspension 7");
    await expect(
      page.getByText("More than one active suspension involves #7"),
    ).toBeVisible();
    await expect(save(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Discard" }).click();
    await speak(page, phrase);
    await save(page).click();
    const end = page.getByRole("button", { name: "End suspension & continue" });
    await expect(end).toHaveCount(2);
    await end.first().click();
    await expect(end).toHaveCount(1);
    await end.click();
    await expect(voice(page)).toBeEnabled();
    const rows = (await persistedEvents(page)).filter(
      (e) => e.eventType !== "startingPlayer",
    );
    expect(rows.map((e) => e.eventType)).toEqual([
      "twoMinuteSuspension",
      "twoMinuteSuspension",
      "twoMinuteSuspensionEnded",
      "twoMinuteSuspensionEnded",
      "shot",
    ]);
    expect(rows[2]).toMatchObject({ event: { suspensionId: rows[0].id } });
    expect(rows[3]).toMatchObject({ event: { suspensionId: rows[1].id } });
  });
  test("confirmation rechecks a remote substitution against the current lineup", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Luna");
    await page.route("**/api/voice/match", (route) =>
      route.fulfill({
        json: {
          ok: true,
          notes: [],
          draft: {
            eventType: "substitution",
            eventGroup: "substitution",
            player: 7,
            event: { playerIn: 12 },
          },
        },
      }),
    );
    await speak(page, "12 for 7");
    await save(page).click();
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "incoming player on the bench" }),
    ).toBeVisible();
    expect(
      (await persistedEvents(page)).filter(
        (e) => e.eventType === "substitution",
      ),
    ).toHaveLength(0);
  });
  test("halftime cancels pending voice input", async ({ page }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "OpenAI", "Rules");
    await voice(page).click();
    await expect(page.getByText(/Listening/)).toBeVisible();
    await page
      .getByRole("button", { name: "Start halftime", exact: true })
      .click();
    await expect(voice(page)).toBeDisabled();
    await expect(page.getByText(/Listening/)).toHaveCount(0);
    await expect(save(page)).toHaveCount(0);
  });
  test("visual review renders parsed event types without showing the transcript", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Rules");
    await ensureBenchPlayer(page.request);
    await page.reload();
    await expect(voice(page)).toBeEnabled();

    const cases = [
      {
        name: "voice-review-saved",
        command: "9 shot saved bottom right unknown position",
        assert: async (card: Locator, review: Locator) => {
          await expect(
            card.getByText("No goal", { exact: true }),
          ).toBeVisible();
          await expect(
            card.getByText("Unknown", { exact: true }),
          ).toBeVisible();
          await expect(
            card.getByText("Bottom right", { exact: true }),
          ).toBeVisible();
          await expect(card.getByTestId("voice-goal-grid")).toHaveAttribute(
            "data-aim",
            "BottomRight",
          );
          await expect(
            review.getByText("#9 is not currently on court"),
          ).toBeVisible();
        },
      },
      {
        name: "voice-review-sub",
        command: "9 for 7",
        assert: async (card: Locator) => {
          await expect(card.getByText("In", { exact: true })).toBeVisible();
          await expect(card.getByText("#9", { exact: true })).toBeVisible();
          await expect(card.getByText("Casey", { exact: true })).toBeVisible();
          await expect(card.getByText("Out", { exact: true })).toBeVisible();
          await expect(card.getByText("#7", { exact: true })).toBeVisible();
          await expect(card.getByText("Alex", { exact: true })).toBeVisible();
        },
      },
      {
        name: "voice-review-suspension",
        command: "12 suspension served by 7",
        assert: async (card: Locator) => {
          await expect(
            card.getByText("2 Minute Suspension", { exact: true }),
          ).toBeVisible();
          await expect(card.getByText("2 min", { exact: true })).toBeVisible();
          await expect(
            card.getByText("Served by", { exact: true }),
          ).toBeVisible();
          await expect(card.getByText("#12", { exact: true })).toBeVisible();
          await expect(card.getByText("#7", { exact: true })).toBeVisible();
        },
      },
      {
        name: "voice-review-defense",
        command: "7 interception",
        assert: async (card: Locator) => {
          await expect(
            card.getByText("Defense", { exact: true }),
          ).toBeVisible();
          await expect(
            card.getByText("Interception", { exact: true }),
          ).toBeVisible();
          await expect(card.getByText("#7", { exact: true })).toBeVisible();
        },
      },
      {
        name: "voice-review-yellow-card",
        command: "7 yellow card",
        assert: async (card: Locator) => {
          await expect(
            card.getByText("Sanction", { exact: true }),
          ).toBeVisible();
          await expect(
            card.getByText("Yellow Card", { exact: true }),
          ).toBeVisible();
          await expect(card.getByText("#7", { exact: true })).toBeVisible();
        },
      },
    ];

    for (const item of cases) {
      await page.setViewportSize({ width: 1366, height: 900 });
      await speak(page, item.command);
      const review = page.getByRole("dialog", { name: "Voice event" });
      const card = review.getByTestId("voice-review-event");
      await expect(card).toBeVisible();
      await expect(review.getByText(/Heard/)).toHaveCount(0);
      await expect(review.getByText(item.command)).toHaveCount(0);
      await item.assert(card, review);
      for (const width of [1366, 360]) {
        await page.setViewportSize({
          width,
          height: width === 1366 ? 900 : 844,
        });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.screenshot({
          path: `test-results/screens/${width}/${item.name}.png`,
          animations: "disabled",
        });
      }
      await page.getByRole("button", { name: "Discard" }).click();
    }
  });

  test("voice shots require an explicit position or unknown hint and infer on-target from aim", async ({
    page,
  }) => {
    await startGameWithLineupAndFirstHalf(page);
    await selectVoiceOptions(page, "Browser speech", "Rules");

    await speak(page, "Remate canto superior direito, golo, Alex.");
    await expect(
      page.getByText("Where was the shot taken from?"),
    ).toBeVisible();
    await expect(save(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Discard" }).click();

    await speak(
      page,
      "Remate canto superior direito, golo, Alex, posição desconhecida.",
    );
    const review = page.getByRole("dialog", { name: "Voice event" });
    const card = review.getByTestId("voice-review-event");
    await expect(card.getByText("Goal", { exact: true })).toBeVisible();
    await expect(card.getByText("Unknown", { exact: true })).toBeVisible();
    await expect(card.getByText("Top right", { exact: true })).toBeVisible();
    await expect(card.getByTestId("voice-goal-grid")).toHaveAttribute(
      "data-aim",
      "TopRight",
    );
    await save(page).click();
    await expect(voice(page)).toBeEnabled();

    await speak(
      page,
      "Alex, remate falhado, canto superior direito, nove metros.",
    );
    await expect(card.getByText("No goal", { exact: true })).toBeVisible();
    await expect(card.getByText("9m+", { exact: true })).toBeVisible();
    await expect(card.getByText("Top right", { exact: true })).toBeVisible();
    await expect(card.getByTestId("voice-goal-grid")).toHaveAttribute(
      "data-aim",
      "TopRight",
    );
    await save(page).click();
    await expect(voice(page)).toBeEnabled();

    const shots = (await persistedEvents(page)).filter(
      (event) => event.eventType === "shot",
    );
    expect(shots.map((event) => event.event)).toEqual([
      {
        goal: true,
        direction: "OnTarget",
        position: "unknown",
        aim: "TopRight",
      },
      {
        goal: false,
        direction: "OnTarget",
        position: "9m+",
        aim: "TopRight",
      },
    ]);
  });
});

async function expectCountdownDecrease(countdown: Locator) {
  const seconds = async () =>
    Number.parseInt((await countdown.textContent()) ?? "", 10);
  const initial = await seconds();
  await expect.poll(seconds).toBeLessThan(initial);
}
