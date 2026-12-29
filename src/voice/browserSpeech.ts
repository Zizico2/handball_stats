import { createCapture } from "./captureSession";
import type { SpeechProvider } from "./speechProvider";

interface BrowserSpeechResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface BrowserSpeechEvent {
  results: ArrayLike<BrowserSpeechResult>;
}

interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((event: BrowserSpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

function recognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

export const browserSpeechProvider: SpeechProvider = {
  id: "local",
  label: "Browser speech",
  description:
    "Browser speech recognition. Your browser may use a remote service.",
  isAvailable: () => recognitionConstructor() !== null,
  start({ maxDurationMs, onTranscribing, onListening }) {
    const Ctor = recognitionConstructor();
    let recognition: BrowserSpeechRecognition | undefined;
    const capture = createCapture<string>(
      maxDurationMs,
      "",
      () => {
        onTranscribing();
        recognition?.stop();
      },
      (aborted) => {
        if (!recognition) return;
        recognition.onstart =
          recognition.onresult =
          recognition.onend =
          recognition.onerror =
            null;
        if (aborted) recognition.abort();
      },
    );

    try {
      if (!Ctor) throw new Error("This browser has no speech recognition");
      recognition = new Ctor();
      recognition.lang = navigator.language;
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      let transcript = "";
      recognition.onresult = ({ results }) => {
        transcript = Array.from(results)
          .filter((piece) => piece.isFinal)
          .map((piece) => piece[0].transcript.trim())
          .join(" ")
          .trim();
      };
      recognition.onerror = ({ error }) => {
        if (error === "no-speech") capture.complete("");
        else capture.fail(new Error(`Speech recognition failed (${error})`));
      };
      recognition.onend = () => capture.complete(transcript);
      recognition.onstart = () => capture.started(onListening);
      recognition.start();
    } catch (error) {
      capture.fail(error);
    }
    return capture.session;
  },
};
