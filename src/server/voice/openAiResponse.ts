import "server-only";
import z from "zod";

export class OpenAiHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const apiError = z.object({ error: z.object({ message: z.string() }) });

export async function readOpenAiResponse(response: Response): Promise<unknown> {
  const payload: unknown = await response.json().catch((error) => {
    if (error instanceof SyntaxError) return null;
    throw error;
  });
  if (!response.ok) {
    const failure = apiError.safeParse(payload);
    throw new OpenAiHttpError(
      response.status,
      failure.data?.error.message ?? `OpenAI returned ${response.status}`,
    );
  }
  return payload;
}
