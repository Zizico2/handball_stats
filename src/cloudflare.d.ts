// Expose the Worker bindings used by the OpenNext request context.
interface CloudflareEnv {
  VOICE_LIMIT: RateLimit;
  OPENAI_ENABLED?: string;
  OPENAI_API_KEY?: string;
}
