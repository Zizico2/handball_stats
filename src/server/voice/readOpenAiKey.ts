// Uploaded Worker versions can inherit secrets. Require an explicit opt-in
// from this version, including when process.env contains an inherited key.
export function workerOpenAiKey(
  env: Pick<CloudflareEnv, "OPENAI_ENABLED" | "OPENAI_API_KEY">,
) {
  return env.OPENAI_ENABLED === "true"
    ? env.OPENAI_API_KEY?.trim() || undefined
    : undefined;
}

export async function readOpenAiKey(): Promise<string | undefined> {
  if (process.env.NODE_ENV !== "production")
    return process.env.OPENAI_API_KEY?.trim() || undefined;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return workerOpenAiKey(env);
  } catch (error) {
    console.warn(
      "Unable to read Cloudflare voice configuration",
      error instanceof Error ? error.name : "Unknown error",
    );
    return undefined;
  }
}
