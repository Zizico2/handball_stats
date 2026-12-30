import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Stack } from "@astryxdesign/core/Stack";
export function ActiveGamePageSkeleton() {
  return (
    <Stack padding={4} gap={3} role="region" aria-label="Loading active match">
      <Skeleton width="45%" height={64} />
      <Skeleton height={56} />
      <Skeleton height={228} />
      <Skeleton height={128} />
    </Stack>
  );
}
export function NewGamePageSkeleton() {
  return (
    <Stack padding={4} gap={3}>
      <Skeleton width="40%" height={36} />
      <Skeleton height={48} />
      <Skeleton height={48} />
    </Stack>
  );
}
export function CreateTeamsPageSkeleton() {
  return (
    <Stack padding={4} gap={3}>
      <Skeleton width="45%" height={36} />
      {[1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} height={56} />
      ))}
    </Stack>
  );
}
