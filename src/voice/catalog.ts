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

export async function loadServerVoiceCatalog(signal?: AbortSignal) {
  const empty = { providers: [], matchers: [] };
  try {
    const response = await fetch("/api/voice/providers", {
      signal: voiceSignal(signal, VOICE_TIMEOUT_MS),
    });
    if (!response.ok) return empty;
    const catalog = voiceCatalogSchema.safeParse(await response.json());
    return catalog.data ?? empty;
  } catch {
    signal?.throwIfAborted();
    return empty;
  }
}
