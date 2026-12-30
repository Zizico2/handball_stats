"use client";
import { Banner } from "@astryxdesign/core/Banner";
import { useAuth } from "@clerk/nextjs";
import { QueryClient } from "@tanstack/query-core";
import { DbClient, DbProvider } from "@tanstack/react-db";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { MatchProvider } from "@/components/MatchProvider";
import { Action } from "@/components/ui/Court";
import { collectionQueries } from "@/sdk/client";

export function Providers({
  children,
  userId,
}: {
  children: ReactNode;
  userId: string | null;
}) {
  const auth = useAuth();
  if (!userId || (auth.isLoaded && auth.userId !== userId)) return null;
  return <Account key={userId}>{children}</Account>;
}
function Account({ children }: { children: ReactNode }) {
  const [{ db, queryClient }] = useState(() => {
    const queryClient = new QueryClient();
    return {
      db: new DbClient({ queryClient, collectionQueries }),
      queryClient,
    };
  });
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current) {
          void db.cleanup();
          queryClient.clear();
        }
      });
    };
  }, [db, queryClient]);
  const cache = queryClient.getQueryCache();
  const failed = useSyncExternalStore(
    cache.subscribe,
    () =>
      cache
        .getAll()
        .some((q) => q.state.status === "error" && q.state.data !== undefined),
    () => false,
  );
  return (
    <DbProvider client={db}>
      {failed && (
        <Banner
          status="warning"
          role="alert"
          title="Refresh failed. Showing previous data."
          endContent={
            <Action
              onClick={() =>
                void queryClient.refetchQueries({ type: "active" })
              }
            >
              Retry
            </Action>
          }
        />
      )}
      <MatchProvider>{children}</MatchProvider>
    </DbProvider>
  );
}

import { LinkProvider } from "@astryxdesign/core/Link";
import { Theme } from "@astryxdesign/core/theme";
import Link from "next/link";
import { arcazziTheme } from "@/themes/arcazzi/generated/arcazzi";
export function Appearance({ children }: { children: ReactNode }) {
  return (
    <Theme theme={arcazziTheme} mode="dark">
      <LinkProvider component={Link}>{children}</LinkProvider>
    </Theme>
  );
}
