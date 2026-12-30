import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

interface PreviewOptions {
  organization: string;
  token: string;
  group: string;
  pullRequest: string;
  fetch?: typeof fetch;
}

export function previewDatabaseName(pullRequest: string) {
  if (!/^[1-9]\d*$/.test(pullRequest))
    throw Error("PR_NUMBER must be a pull request number");
  return `arcazzi-pr-${pullRequest}`;
}

function api(options: PreviewOptions) {
  const send = options.fetch ?? fetch;
  const base = `https://api.turso.tech/v1/organizations/${encodeURIComponent(options.organization)}/databases`;
  return (method: string, path = "", body?: object) =>
    send(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${options.token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
}

// Report only the status. Response bodies can carry credentials.
function requireOk(response: Response, action: string) {
  if (!response.ok) throw Error(`Turso ${action} failed: ${response.status}`);
  return response;
}

export async function ensurePreviewDatabase(options: PreviewOptions) {
  const request = api(options);
  const name = previewDatabaseName(options.pullRequest);
  let found = await request("GET", `/${name}`);
  if (found.status === 404) {
    const created = await request("POST", "", { name, group: options.group });
    // Another run may have created it since the lookup.
    if (created.status !== 409) requireOk(created, "create");
    found = await request("GET", `/${name}`);
  }
  requireOk(found, "lookup");
  const { database } = (await found.json()) as {
    database?: { Hostname?: string };
  };
  if (!database?.Hostname) throw Error("Turso lookup returned no hostname");
  const issued = requireOk(
    await request(
      "POST",
      `/${name}/auth/tokens?expiration=30d&authorization=full-access`,
    ),
    "token",
  );
  const { jwt } = (await issued.json()) as { jwt?: string };
  if (!jwt) throw Error("Turso returned no database token");
  return { url: `libsql://${database.Hostname}`, token: jwt };
}

export async function deletePreviewDatabase(options: PreviewOptions) {
  const response = await api(options)(
    "DELETE",
    `/${previewDatabaseName(options.pullRequest)}`,
  );
  if (response.status !== 404) requireOk(response, "delete");
}

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw Error(`${name} is required`);
  return value;
}

async function main() {
  const mode = process.argv[2];
  if (mode !== "ensure" && mode !== "delete")
    throw Error("Use ensure or delete");
  const options = {
    organization: required("TURSO_ORGANIZATION"),
    token: required("TURSO_PLATFORM_TOKEN"),
    group: mode === "ensure" ? required("TURSO_GROUP") : "",
    pullRequest: required("PR_NUMBER"),
  };
  if (mode === "delete") return deletePreviewDatabase(options);
  const environment = required("GITHUB_ENV");
  const database = await ensurePreviewDatabase(options);
  console.log(`::add-mask::${database.token}`);
  appendFileSync(
    environment,
    `TURSO_DATABASE_URL=${database.url}\nTURSO_AUTH_TOKEN=${database.token}\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
