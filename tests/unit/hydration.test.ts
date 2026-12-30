import { DbClient } from "@tanstack/db";
import { QueryClient } from "@tanstack/query-core";
import { expect, test } from "vitest";
import { teamsLiveQuery } from "@/collections";
import { testClientId } from "@/testing/clientId";

function account(name: string) {
  return new DbClient({
    queryClient: new QueryClient(),
    collectionQueries: {
      listTeamsQuery: async () => [{ id: testClientId(1), name }],
    },
  });
}
test("transport only prepared results and isolate user changes", async () => {
  const a = account("North"),
    b = account("South"),
    browser = account("North");
  try {
    await Promise.all([
      a.preloadLiveQuery(teamsLiveQuery),
      b.preloadLiveQuery(teamsLiveQuery),
    ]);
    const serialize = (db: DbClient) =>
      JSON.stringify(db.dehydrate({ shouldDehydrateCollection: () => false }));
    expect(serialize(a)).toContain("North");
    expect(serialize(b)).not.toContain("North");
    browser.hydrate(JSON.parse(serialize(a)));
    expect(serialize(browser)).toContain("North");
    await browser.cleanup();
    expect(serialize(browser)).not.toContain("North");
  } finally {
    await Promise.all([a.cleanup(), b.cleanup(), browser.cleanup()]);
  }
});
