declare namespace Cloudflare {
  interface Env {
    VOICE_LIMIT: RateLimit;
    OPENAI_ENABLED: string;
    OPENAI_API_KEY: string;
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}

interface Env {
  VOICE_LIMIT: RateLimit;
  OPENAI_ENABLED: string;
  OPENAI_API_KEY: string;
  TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
}
