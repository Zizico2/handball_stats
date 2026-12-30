import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const folder = mkdtempSync(join(tmpdir(), "arcazzi-e2e-"));
process.env.TURSO_DATABASE_URL = `file:${join(folder, "test.db")}`;
process.env.TURSO_AUTH_TOKEN = "";
const production = process.env.E2E_PRODUCTION === "1";
const cleanup = () => rmSync(folder, { force: true, recursive: true });
process.on("exit", cleanup);
execFileSync("bun", ["run", "db:migrate"], { stdio: "inherit" });
if (production) execFileSync("bun", ["run", "build"], { stdio: "inherit" });
const next = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    production ? "start" : "dev",
    "-p",
    process.argv[2],
  ],
  { stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => next.kill(signal));
next.on("exit", (code) => {
  process.exitCode = code ?? 0;
});
