import "server-only";
export function openAiKey(env: { OPENAI_API_KEY?: string }) {
  return env.OPENAI_API_KEY?.trim() || undefined;
}
export async function readOpenAiKey() {
  return openAiKey({ OPENAI_API_KEY: process.env.OPENAI_API_KEY });
}
