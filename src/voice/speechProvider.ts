import z from "zod";
import type { CaptureSession } from "./captureSession";

export const speechProviderIdSchema = z.enum(["openai", "local"]);
export type SpeechProviderId = z.infer<typeof speechProviderIdSchema>;

export interface SpeechCaptureRequest {
  keywords: string[];
  maxDurationMs: number;
  onListening?: () => void;
  onFinalizing?: () => void;
  onTranscribing: () => void;
}

/** Cancelling an unfinished utterance resolves with an empty transcript. */
export type SpeechCaptureSession = CaptureSession<string>;

export interface SpeechProvider {
  id: SpeechProviderId;
  label: string;
  description: string;
  isAvailable: () => boolean;
  start: (request: SpeechCaptureRequest) => SpeechCaptureSession;
}
