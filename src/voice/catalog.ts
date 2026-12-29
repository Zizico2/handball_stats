import z from "zod";
import { VOICE_TIMEOUT_MS } from "./constants";
import { speechProviderIdSchema } from "./speechProvider";
import { voiceSignal } from "./transport";

const status = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  available: z.boolean(),
});
export const voiceCatalogSchema = z.object({
  providers: z.array(
    status.extend({ id: speechProviderIdSchema.exclude(["local"]) }),
  ),
  matchers: z.array(status),
});
export type ServerVoiceMatcherStatus = z.infer<typeof status>;

export type VoiceCatalog = z.infer<typeof voiceCatalogSchema>;

const emptyCatalog: VoiceCatalog = { providers: [], matchers: [] };

/** Returns null when discovery failed, so callers can try again. */
export async function loadServerVoiceCatalog(
  signal?: AbortSignal,
): Promise<VoiceCatalog | null> {
  try {
    const response = await fetch("/api/voice/providers", {
      signal: voiceSignal(signal, VOICE_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const catalog = voiceCatalogSchema.safeParse(await response.json());
    return catalog.data ?? null;
  } catch {
    signal?.throwIfAborted();
    return null;
  }
}

function waitToRetry(delay: number, signal: AbortSignal) {
  const browser = typeof window === "undefined" ? null : window;
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      browser?.removeEventListener("online", done);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, delay);
    // Retry as soon as the connection returns.
    browser?.addEventListener("online", done);
    signal.addEventListener("abort", done);
  });
}

// Offer browser options at once after a failure, then keep looking for the server.
export async function discoverVoiceCatalog(
  update: (catalog: VoiceCatalog) => void,
  signal: AbortSignal,
  wait = waitToRetry,
) {
  for (
    let delay = 5_000;
    !signal.aborted;
    delay = Math.min(delay * 2, 60_000)
  ) {
    const catalog = await loadServerVoiceCatalog(signal);
    if (signal.aborted) return;
    update(catalog ?? emptyCatalog);
    if (catalog) return;
    await wait(delay, signal);
  }
}
