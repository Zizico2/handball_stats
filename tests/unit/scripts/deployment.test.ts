import { describe, expect, it, vi } from "vitest";
import {
  deletePreviewDatabase,
  ensurePreviewDatabase,
  previewDatabaseName,
} from "../../../scripts/turso-preview";
import {
  deployArguments,
  parseDeploymentUrl,
} from "../../../scripts/vercel-deploy";

const found = () =>
  Response.json({ database: { Hostname: "arcazzi-pr-7-org.turso.io" } });
const missing = () => Response.json({ error: "missing" }, { status: 404 });
const token = () => Response.json({ jwt: "database-token" });

function options(...responses: Response[]) {
  const send = vi.fn<typeof fetch>();
  for (const response of responses) send.mockResolvedValueOnce(response);
  return {
    send,
    values: {
      organization: "org",
      token: "platform-token",
      group: "default",
      pullRequest: "7",
      fetch: send,
    },
  };
}
const methods = (send: ReturnType<typeof options>["send"]) =>
  send.mock.calls.map(([, init]) => init?.method);

describe("preview databases", () => {
  it("only names databases after a pull request number", () => {
    expect(previewDatabaseName("7")).toBe("arcazzi-pr-7");
    for (const value of ["", "0", "7/../arcazzi", "production"])
      expect(() => previewDatabaseName(value)).toThrow("pull request number");
  });

  it("reuses an existing database", async () => {
    const { send, values } = options(found(), token());
    await expect(ensurePreviewDatabase(values)).resolves.toEqual({
      url: "libsql://arcazzi-pr-7-org.turso.io",
      token: "database-token",
    });
    expect(methods(send)).toEqual(["GET", "POST"]);
    expect(String(send.mock.calls[1][0])).toContain("/arcazzi-pr-7/auth/token");
  });

  it("creates a missing database in the configured group", async () => {
    const { send, values } = options(
      missing(),
      Response.json({}),
      found(),
      token(),
    );
    await ensurePreviewDatabase(values);
    expect(methods(send)).toEqual(["GET", "POST", "GET", "POST"]);
    expect(JSON.parse(String(send.mock.calls[1][1]?.body))).toEqual({
      name: "arcazzi-pr-7",
      group: "default",
    });
  });

  it("accepts a database created by a concurrent run", async () => {
    const { values } = options(
      missing(),
      Response.json({}, { status: 409 }),
      found(),
      token(),
    );
    await expect(ensurePreviewDatabase(values)).resolves.toHaveProperty(
      "token",
      "database-token",
    );
  });

  it("reports failures without the response body", async () => {
    const { values } = options(
      Response.json({ error: "secret detail" }, { status: 500 }),
    );
    await expect(ensurePreviewDatabase(values)).rejects.toThrow(
      /^Turso lookup failed: 500$/,
    );
  });

  it("treats an already deleted database as cleaned up", async () => {
    await deletePreviewDatabase(options(missing()).values);
    await expect(
      deletePreviewDatabase(options(Response.json({}, { status: 403 })).values),
    ).rejects.toThrow("Turso delete failed: 403");
  });
});

describe("Vercel deployment", () => {
  it("always names the target and the migrated database", () => {
    const database = { url: "libsql://db.turso.io", token: "secret" };
    expect(deployArguments("preview", database)).toEqual(
      expect.arrayContaining([
        "--prebuilt",
        "--environment=preview",
        "TURSO_DATABASE_URL=libsql://db.turso.io",
        "TURSO_AUTH_TOKEN=secret",
      ]),
    );
    expect(() => deployArguments(undefined, database)).toThrow(
      "Use preview or production",
    );
  });

  it("reads plain and JSON deployment output", () => {
    const url = "https://arcazzi-abc.vercel.app";
    expect(parseDeploymentUrl(`${url}\n`)).toBe(url);
    expect(parseDeploymentUrl(JSON.stringify({ deployment: { url } }))).toBe(
      url,
    );
    expect(
      parseDeploymentUrl(JSON.stringify({ url: "arcazzi-abc.vercel.app" })),
    ).toBe(url);
  });

  it("rejects output without one clean deployment URL", () => {
    for (const output of ["", "{}", "https://a.vercel.app\nurl=other"])
      expect(() => parseDeploymentUrl(output)).toThrow("Vercel returned");
  });
});
