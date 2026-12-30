import { Stack } from "@astryxdesign/core/Stack";
import { Suspense } from "react";
import {
  PastGameDetailContent,
  PastGameDetailShell,
} from "@/components/PastGameDetail";
import {
  PastGameDetailHeaderSkeleton,
  PastGameEventLogSkeleton,
} from "@/components/PastGamesSkeletons";

interface PastGameDetailPageProps {
  params: Promise<{
    gameId: string;
  }>;
}

function PastGameDetailFallback() {
  return (
    <>
      <PastGameDetailHeaderSkeleton />
      <PastGameEventLogSkeleton />
    </>
  );
}

export default function PastGameDetailPage({
  params,
}: PastGameDetailPageProps) {
  return (
    <Stack gap={3} padding={4}>
      <Stack gap={3} padding={4}>
        <PastGameDetailShell />
        <Suspense fallback={<PastGameDetailFallback />}>
          <PastGameDetailContent params={params} />
        </Suspense>
      </Stack>
    </Stack>
  );
}
