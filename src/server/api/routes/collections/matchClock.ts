import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { clientIdSchema, matchClockCommandSchema } from "@/datamodel";
import type { ApiEnv } from "@/server/api/types";
import { getDb } from "@/server/db";
import { applyMatchClockCommand } from "@/server/matchClock";

const paramsSchema = z.object({
  gameId: clientIdSchema,
});

export const matchClockRoutes = new Hono<ApiEnv>().post(
  "/:gameId",
  zValidator("param", paramsSchema),
  zValidator("json", matchClockCommandSchema),
  async (c) => {
    const { gameId } = c.req.valid("param");
    const { userId } = c.env;
    const result = await applyMatchClockCommand(
      await getDb(),
      userId,
      gameId,
      c.req.valid("json"),
      Date.now(),
    );

    return c.json({ ...result, serverNowMs: Date.now() });
  },
);
