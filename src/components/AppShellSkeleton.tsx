import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Stack } from "@astryxdesign/core/Stack";
export default function AppShellSkeleton() {
  return (
    <Stack padding={4} gap={3}>
      <Skeleton width="40%" height={36} />
      <Skeleton height={56} />
      <Skeleton height={120} />
    </Stack>
  );
}
