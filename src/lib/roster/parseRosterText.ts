import { newPlayerNumberSchema } from "@/datamodel";

export type RosterEntry = {
  name: string;
  number: number;
  isGoalkeeper?: boolean;
};
export function parseRosterText(text: string, existing: ReadonlySet<number>) {
  const seen = new Set(existing);
  return text.split(/\r?\n/).flatMap<{
    index: number;
    line: string;
    error: string | null;
    player: RosterEntry | null;
  }>((raw, index) => {
    const line = raw.trim();
    if (!line) return [];
    const first = /^#?(\d+)(?:\s*[-,]\s*|\s+)(.+)$/.exec(line);
    const last = /^(.+?)\s+#?(\d+)$/.exec(line);
    const name = (first?.[2] ?? last?.[1] ?? "").trim();
    const number = Number(first?.[1] ?? last?.[2]);
    const row = { line, index: index + 1 };
    if (
      !/\p{L}/u.test(name) ||
      !newPlayerNumberSchema.safeParse(number).success
    )
      return [{ ...row, error: "Expected a number and name", player: null }];
    if (seen.has(number))
      return [
        {
          ...row,
          error: existing.has(number) ? "Already on roster" : "Repeated number",
          player: null,
        },
      ];
    seen.add(number);
    return [{ ...row, error: null, player: { number, name } }];
  });
}
