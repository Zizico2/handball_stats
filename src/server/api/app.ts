import { Hono } from "hono";
import { collectionsRoutes } from "@/server/api/routes/collections";
import { e2eRoutes } from "@/server/api/routes/e2e";
import { voiceRoutes } from "@/server/api/routes/voice";
import type { ApiEnv } from "@/server/api/types";

export const apiApp = new Hono<ApiEnv>()
  .basePath("/api")
  .route("/collections", collectionsRoutes)
  .route("/voice", voiceRoutes)
  .route("/e2e", e2eRoutes);

export type ApiApp = typeof apiApp;
