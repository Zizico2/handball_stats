import "server-only";
export const llmMatchers = {
  luna: { label: "Luna", model: "gpt-6-luna" },
} as const;

export type LlmMatcherId = keyof typeof llmMatchers;

export function isLlmMatcherId(value: string): value is LlmMatcherId {
  return Object.hasOwn(llmMatchers, value);
}
