import { mock, vi } from "bun:test";

const restorers: Array<() => void> = [];
export function replace(target: object, key: string, value: unknown) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  restorers.push(() => {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  });
  Object.defineProperty(target, key, { configurable: true, value });
}
export function restoreBrowser() {
  for (const restore of restorers.splice(0).reverse()) restore();
  vi.useRealTimers();
}

class FakeRecorder {
  static isTypeSupported = (type: string) => type === "audio/webm";
  mimeType = "audio/webm";
  state = "inactive";
  start() {
    this.state = "recording";
  }
  stop = mock(() => {
    this.state = "inactive";
  });
  ondataavailable?: (event: { data: Blob }) => void;
  onstop?: () => void;
  onerror?: () => void;
  chunk(text: string) {
    this.ondataavailable?.({ data: new Blob([text]) });
  }
}

export function microphone() {
  const stop = mock(() => {});
  const stream = { getTracks: () => [{ stop }] };
  const recorder = new FakeRecorder();
  const getUserMedia = mock(async () => stream);
  replace(navigator, "mediaDevices", { getUserMedia });
  function MediaRecorder() {
    return recorder;
  }
  MediaRecorder.isTypeSupported = FakeRecorder.isTypeSupported;
  replace(globalThis, "MediaRecorder", MediaRecorder);
  return { recorder, stream, stop };
}
