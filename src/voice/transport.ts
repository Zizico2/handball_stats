import z from "zod";
export const transcriptSchema = z.object({ text: z.string().trim() });
export function voiceSignal(signal: AbortSignal | undefined, timeout: number) {
  const deadline = AbortSignal.timeout(timeout);
  return signal ? AbortSignal.any([signal, deadline]) : deadline;
}
export type VoiceFetch<Body extends string | FormData = string> = (
  input: string,
  init: {
    method: "POST";
    headers: Record<string, string>;
    body: Body;
    signal: AbortSignal;
  },
) => Promise<Response>;

export async function readVoiceResponse<T>(
  response: Response,
  schema: z.ZodType<T>,
  fallback: string,
): Promise<T> {
  const payload: unknown = await response.json().catch((error: unknown) => {
    if (error instanceof SyntaxError) return null;
    throw error;
  });
  if (!response.ok) {
    const failure = z.object({ error: z.string() }).safeParse(payload);
    throw new Error(failure.data?.error ?? fallback);
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw new Error(fallback);
  return parsed.data;
}
