import { type CaptureSession, createCapture } from "./captureSession";

type AudioCapture = CaptureSession<Blob | null>;

export function startAudioCapture(
  maxDurationMs: number,
  onListening?: () => void,
  onFinalizing?: () => void,
): AudioCapture {
  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  const capture = createCapture<Blob | null>(
    maxDurationMs,
    null,
    () => {
      onFinalizing?.();
      if (!recorder) capture.complete(null);
      else if (recorder.state !== "inactive") recorder.stop();
    },
    () => {
      stream?.getTracks().forEach((track) => {
        track.stop();
      });
    },
  );

  async function record() {
    const input = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (capture.settled) {
      input.getTracks().forEach((track) => {
        track.stop();
      });
      return;
    }
    stream = input;
    const mimeType = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus",
    ].find((type) => MediaRecorder.isTypeSupported(type));
    const active = new MediaRecorder(
      input,
      mimeType ? { mimeType } : undefined,
    );
    recorder = active;
    const chunks: Blob[] = [];
    active.ondataavailable = ({ data }) => {
      if (!capture.settled && data.size) chunks.push(data);
    };
    active.onstop = () => {
      if (capture.settled) return;
      const type = active.mimeType || chunks[0]?.type || mimeType;
      capture.complete(chunks.length ? new Blob(chunks, { type }) : null);
    };
    active.onerror = () => capture.fail(new Error("Could not record audio"));
    active.start();
    capture.started(onListening);
  }

  void record().catch((error) =>
    capture.fail(
      new Error(
        error instanceof Error && error.name === "NotAllowedError"
          ? "Microphone permission denied"
          : "Could not record audio",
      ),
    ),
  );
  return capture.session;
}

export function browserCanRecordAudio(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof MediaRecorder !== "undefined"
  );
}
