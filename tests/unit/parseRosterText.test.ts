import { expect, test } from "vitest";
import { parseRosterText } from "@/lib/roster/parseRosterText";

test.each([
  "7 Alex",
  "#7 Alex",
  "7 - Alex",
  "7, Alex",
  "7\tAlex",
  "Alex 7",
  "Alex #7",
])("reads %s", (line) => {
  expect(parseRosterText(line, new Set())[0].player).toEqual({
    name: "Alex",
    number: 7,
  });
});
test("distinguishes existing shirts, repeated numbers and bad lines", () => {
  const rows = parseRosterText(
    " 0 Ana-María Silva\r\n\n#00 Bob\n7 Jo\n-2 Name\n5\nNo number\n9007199254740992 Max",
    new Set([7]),
  );
  expect(rows[0].player).toEqual({ name: "Ana-María Silva", number: 0 });
  expect(rows.slice(1).map((row) => row.error)).toEqual([
    "Repeated number",
    "Already on roster",
    ...Array(4).fill("Expected a number and name"),
  ]);
});
