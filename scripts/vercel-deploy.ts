import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function deployArguments(
  target: string | undefined,
  database: { url: string; token: string },
) {
  if (target !== "preview" && target !== "production")
    throw Error("Use preview or production");
  return [
    "deploy",
    "--prebuilt",
    "--yes",
    // Without an explicit target, a new project's first deployment silently
    // becomes Production.
    `--environment=${target}`,
    // Pair the deployment with the database this job has just migrated.
    "--env",
    `TURSO_DATABASE_URL=${database.url}`,
    "--env",
    `TURSO_AUTH_TOKEN=${database.token}`,
  ];
}

/** The CLI prints a bare URL, or a JSON document when it is non-interactive. */
export function parseDeploymentUrl(output: string) {
  const text = output.trim();
  let value: unknown = text;
  if (text.startsWith("{")) {
    const result = JSON.parse(text) as {
      url?: unknown;
      deployment?: { url?: unknown };
    };
    value = result.deployment?.url ?? result.url;
  }
  if (typeof value !== "string") throw Error("Vercel returned no URL");
  const url = value.includes("://") ? value : `https://${value}`;
  if (!/^https:\/\/[a-zA-Z0-9.-]+$/.test(url))
    throw Error("Vercel returned an unexpected deployment URL");
  return url;
}

function main() {
  const url = process.env.TURSO_DATABASE_URL;
  const token = process.env.TURSO_AUTH_TOKEN;
  const version = process.env.VERCEL_CLI_VERSION;
  if (!url || !token || !version)
    throw Error(
      "TURSO_DATABASE_URL, TURSO_AUTH_TOKEN and VERCEL_CLI_VERSION are required",
    );
  const result = spawnSync(
    "bunx",
    [`vercel@${version}`, ...deployArguments(process.argv[2], { url, token })],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  // Don't include the arguments, which hold the database token.
  if (result.status !== 0) throw Error("Vercel deployment failed");
  const deployment = parseDeploymentUrl(result.stdout);
  console.log(deployment);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `url=${deployment}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
