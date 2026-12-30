import { Stack } from "@astryxdesign/core/Stack";
import { Suspense } from "react";
import { PastGamesList } from "@/components/PastGamesList";
import {
  PastGamesHeader,
  PastGamesListSkeleton,
} from "@/components/PastGamesSkeletons";

export default function PastGamesPage() {
  return (
    <Stack gap={3} padding={4}>
      <PastGamesHeader />
      <Suspense fallback={<PastGamesListSkeleton />}>
        <PastGamesList />
      </Suspense>
    </Stack>
  );
}
