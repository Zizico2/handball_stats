export {
  default as PastGamesListSkeleton,
  default as PastGameDetailHeaderSkeleton,
  default as PastGameEventLogSkeleton,
} from "./AppShellSkeleton";
export function PastGamesHeader() {
  return (
    <>
      <h1>Past Games</h1>
      <p>Open any finished game to inspect its event log.</p>
    </>
  );
}
