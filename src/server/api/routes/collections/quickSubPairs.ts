import { zValidator } from "@hono/zod-validator";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ClientId } from "@/datamodel";
import { type AppDb, dbRowToQuickSubPair, quickSubPairToDbRow } from "@/db";
import * as schema from "@/db/schema";
import { parseClientId } from "@/lib/clientId";
import type { ApiEnv } from "@/server/api/types";
import { getDb } from "@/server/db";
import { getTeamsByClientId } from "@/server/dbClientIds";
import { idsSchema, quickSubPairsArraySchema } from "./shared";

async function loadPlayerClientIdsByInternalId(
  db: AppDb,
  userId: string,
  ids: number[],
): Promise<Map<number, ClientId>> {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return new Map();

  const rows = await db
    .select({
      id: schema.teamPlayers.id,
      clientId: schema.teamPlayers.clientId,
    })
    .from(schema.teamPlayers)
    .where(
      and(
        eq(schema.teamPlayers.userId, userId),
        inArray(schema.teamPlayers.id, uniqueIds),
      ),
    );

  return new Map(rows.map((row) => [row.id, parseClientId(row.clientId)]));
}

export const quickSubPairsRoutes = new Hono<ApiEnv>()
  .get("/", async (c) => {
    const { userId } = c.env;
    const db = await getDb();
    const rows = await db
      .select({
        pair: schema.quickSubPairs,
        teamClientId: schema.teams.clientId,
      })
      .from(schema.quickSubPairs)
      .innerJoin(
        schema.teams,
        and(
          eq(schema.teams.userId, schema.quickSubPairs.userId),
          eq(schema.teams.id, schema.quickSubPairs.teamId),
        ),
      )
      .where(eq(schema.quickSubPairs.userId, userId));

    const referencedIds = rows.flatMap(({ pair }) => [
      pair.playerAId,
      pair.playerBId,
    ]);
    const clientIdsByInternalId = await loadPlayerClientIdsByInternalId(
      db,
      userId,
      referencedIds,
    );

    return c.json(
      rows.map(({ pair, teamClientId }) => {
        const playerAId = clientIdsByInternalId.get(pair.playerAId);
        const playerBId = clientIdsByInternalId.get(pair.playerBId);
        if (!playerAId || !playerBId) {
          throw new Error("Quick-sub pair references a missing team player");
        }
        return dbRowToQuickSubPair(pair, teamClientId, {
          playerAId,
          playerBId,
        });
      }),
    );
  })
  .post("/", zValidator("json", quickSubPairsArraySchema), async (c) => {
    const items = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();
    const teamsByClientId = await getTeamsByClientId(
      db,
      userId,
      items.map((item) => item.teamId),
    );

    if (items.some((item) => !teamsByClientId.has(item.teamId))) {
      throw new HTTPException(400, {
        message: "Quick-sub pairs must reference an existing team",
      });
    }

    const internalTeamIds = [...teamsByClientId.values()].map(
      (team) => team.id,
    );
    const rosterRows =
      internalTeamIds.length === 0
        ? []
        : await db
            .select({
              id: schema.teamPlayers.id,
              clientId: schema.teamPlayers.clientId,
              teamId: schema.teamPlayers.teamId,
            })
            .from(schema.teamPlayers)
            .where(
              and(
                eq(schema.teamPlayers.userId, userId),
                inArray(schema.teamPlayers.teamId, internalTeamIds),
                isNull(schema.teamPlayers.archivedAt),
              ),
            );
    const rosterByTeamAndClientId = new Map(
      rosterRows.map((row) => [`${row.teamId}:${row.clientId}`, row]),
    );

    const resolvedRows = items.map((item) => {
      const team = teamsByClientId.get(item.teamId);
      if (!team) {
        throw new HTTPException(400, {
          message: "Quick-sub pairs must reference an existing team",
        });
      }

      const playerA = rosterByTeamAndClientId.get(
        `${team.id}:${item.playerAId}`,
      );
      const playerB = rosterByTeamAndClientId.get(
        `${team.id}:${item.playerBId}`,
      );
      if (!playerA || !playerB || playerA.id === playerB.id) {
        throw new HTTPException(400, {
          message:
            "Quick-sub pairs must reference distinct active players rostered on the team",
        });
      }

      return {
        item,
        row: quickSubPairToDbRow(item, userId, team.id, {
          playerAId: playerA.id,
          playerBId: playerB.id,
        }),
        resolvedIds: {
          playerAId: item.playerAId,
          playerBId: item.playerBId,
        },
      };
    });

    const inserted = await db
      .insert(schema.quickSubPairs)
      .values(resolvedRows.map(({ row }) => row))
      .returning();
    const byClientId = new Map(
      resolvedRows.map((entry) => [entry.item.id, entry]),
    );

    return c.json(
      inserted.map((row) => {
        const entry = byClientId.get(parseClientId(row.clientId));
        if (!entry) throw new Error("Inserted pair was not in the request");
        return dbRowToQuickSubPair(row, entry.item.teamId, entry.resolvedIds);
      }),
    );
  })
  .delete("/", zValidator("json", idsSchema), async (c) => {
    const ids = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();

    if (ids.length === 0) return c.body(null, 204);

    await db
      .delete(schema.quickSubPairs)
      .where(
        and(
          eq(schema.quickSubPairs.userId, userId),
          inArray(schema.quickSubPairs.clientId, ids),
        ),
      );

    return c.body(null, 204);
  });
