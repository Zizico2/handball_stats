import { readdir, readFile } from "node:fs/promises";

const root = ".next/static";
const markers = [
  "@libsql/client",
  "TURSO_AUTH_TOKEN",
  "OPENAI_API_KEY",
  "CLERK_SECRET_KEY",
  "Extract one spoken handball event in any language",
];
const chunks = (await readdir(root, { recursive: true })).filter((file) =>
  file.endsWith(".js"),
);
if (!chunks.length) throw Error("No browser chunks found");
for (const file of chunks) {
  const source = await readFile(`${root}/${file}`, "utf8");
  for (const marker of markers)
    if (source.includes(marker)) throw Error(`${file} contains ${marker}`);
}
console.log("Checked", chunks.length, "browser chunks");
