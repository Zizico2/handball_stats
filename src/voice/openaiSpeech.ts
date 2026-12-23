import { audioFilenameForMime } from "./audioFilename";
import { VOICE_TIMEOUT_MS } from "./constants";
import { browserCanRecordAudio, startAudioCapture } from "./recordAudio";
import type { SpeechProvider } from "./speechProvider";
import { readVoiceResponse, transcriptSchema, voiceSignal } from "./transport";

async function uploadVoiceClip(
  audio: Blob,
  keywords: string[],
  signal: AbortSignal,
): Promise<string> {
  const filename = audioFilenameForMime(audio.type);
  if (!filename) throw new Error("Unsupported audio format");
  const form = new FormData();
  form.set("provider", "openai");
  form.set("file", audio, filename);
  form.set("keywords", JSON.stringify(keywords));

  const response = await fetch("/api/voice/transcribe", {
    method: "POST",
    body: form,
    signal: voiceSignal(signal, VOICE_TIMEOUT_MS + 5000),
  });
  return (
    await readVoiceResponse(response, transcriptSchema, "Transcription failed")
  ).text;
}

export const openAiSpeechProvider: SpeechProvider = {
  id: "openai",
  label: "OpenAI",
  description:
    "OpenAI receives the audio and roster keywords, including player names.",
  isAvailable: browserCanRecordAudio,
  start: ({
    keywords,
    maxDurationMs,
    onListening,
    onFinalizing,
    onTranscribing,
  }) => {
    const controller = new AbortController();
    const capture = startAudioCapture(maxDurationMs, onListening, onFinalizing);
    return {
      finish: capture.finish,
      cancel() {
        controller.abort();
        capture.cancel();
      },
      result: capture.result
        .then(async (recorded) => {
          if (!recorded || controller.signal.aborted) return "";
          onTranscribing();
          const text = await uploadVoiceClip(
            recorded,
            keywords,
            controller.signal,
          );
          return controller.signal.aborted ? "" : text;
        })
        .catch((error) => {
          if (controller.signal.aborted) return "";
          throw error;
        }),
    };
  },
};
