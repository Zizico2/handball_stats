import { useEffect, useState } from "react";
import { browserSpeechProvider } from "./browserSpeech";
import { loadServerVoiceCatalog } from "./catalog";
import { RULES_MATCHER_ID } from "./constants";
import { preferredMatcher } from "./eventMatcher";
import { openAiSpeechProvider } from "./openaiSpeech";
import {
  type SpeechProviderId,
  speechProviderIdSchema,
} from "./speechProvider";

const providers = {
  local: browserSpeechProvider,
  openai: openAiSpeechProvider,
};
const providerKey = "arcazzi.voice.provider";
const matcherKey = "arcazzi.voice.matcher";

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Storage is optional in private browsing. */
  }
}

export function useVoicePreferences() {
  const [speech, setSpeech] = useState<SpeechProviderId>();
  const [matcher, setMatcher] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<Awaited<
    ReturnType<typeof loadServerVoiceCatalog>
  > | null>(null);
  useEffect(() => {
    try {
      setSpeech(
        speechProviderIdSchema.safeParse(localStorage.getItem(providerKey))
          .data,
      );
      setMatcher(localStorage.getItem(matcherKey));
    } catch {
      /* Use defaults if storage is blocked. */
    }
    const controller = new AbortController();
    void loadServerVoiceCatalog(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setCatalog(result);
      })
      .catch((error) => {
        if (!controller.signal.aborted) throw error;
      });
    return () => controller.abort();
  }, []);
  const openAiConfigured =
    catalog?.providers.some((p) => p.id === "openai" && p.available) ?? false;
  const providerId =
    speech ??
    (catalog && !openAiConfigured && providers.local.isAvailable()
      ? "local"
      : "openai");
  const provider = providers[providerId];
  const serverMatchers = catalog?.matchers ?? [];
  const matcherId =
    catalog || matcher === RULES_MATCHER_ID
      ? preferredMatcher(matcher, serverMatchers)
      : null;
  const providerReady =
    !!matcherId &&
    provider.isAvailable() &&
    (providerId === "local" || openAiConfigured);
  return {
    provider,
    providerId,
    providerReady,
    openAiConfigured,
    matcherId,
    serverMatchers,
    loading: !catalog,
    chooseProvider(id: SpeechProviderId) {
      setSpeech(id);
      remember(providerKey, id);
    },
    chooseMatcher(id: string) {
      setMatcher(id);
      remember(matcherKey, id);
    },
  };
}
