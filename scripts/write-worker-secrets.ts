import { writeFileSync } from "node:fs";

export function workerSecrets(
  clerk: string | undefined,
  openai: string | undefined,
) {
  const CLERK_SECRET_KEY = clerk?.trim();
  if (!CLERK_SECRET_KEY) throw new Error("Missing CLERK_SECRET_KEY");
  const OPENAI_API_KEY = openai?.trim();
  return OPENAI_API_KEY
    ? { CLERK_SECRET_KEY, OPENAI_API_KEY }
    : { CLERK_SECRET_KEY };
}

if (import.meta.main) {
  const file = process.argv[2];
  if (!file) throw new Error("Expected the temporary secrets file path");
  const secrets = workerSecrets(
    process.env.CLERK_SECRET_KEY,
    process.env.OPENAI_API_KEY,
  );
  writeFileSync(file, JSON.stringify(secrets), { mode: 0o600, flag: "wx" });
  // Only this non-secret boolean is consumed by the workflow.
  console.log(Boolean(secrets.OPENAI_API_KEY));
}
