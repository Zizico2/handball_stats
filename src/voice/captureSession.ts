export interface CaptureSession<T> {
  finish(): void;
  cancel(): void;
  result: Promise<T>;
}

// Stopping capture is asynchronous. Bound the wait for the final browser event.
const FINALIZE_MS = 5_000;

export function createCapture<T>(
  duration: number,
  empty: T,
  stop: () => void,
  cleanup: (aborted: boolean) => void,
) {
  let state: "preparing" | "listening" | "finishing" | "settled" = "preparing";
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const result = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  let timer = setTimeout(
    () => fail(new Error("Timed out waiting for the microphone")),
    30_000,
  );
  function started(onListening?: () => void) {
    if (state !== "preparing") return;
    state = "listening";
    clearTimeout(timer);
    timer = setTimeout(finish, duration);
    onListening?.();
  }

  function settle(aborted: boolean, complete: () => void) {
    if (state === "settled") return;
    state = "settled";
    clearTimeout(timer);
    try {
      cleanup(aborted);
    } finally {
      complete();
    }
  }
  function fail(error: unknown) {
    settle(true, () => reject(error));
  }
  function finish() {
    if (state === "preparing") return settle(true, () => resolve(empty));
    if (state !== "listening") return;
    state = "finishing";
    clearTimeout(timer);
    timer = setTimeout(
      () => fail(new Error("Timed out waiting for speech capture to finish")),
      FINALIZE_MS,
    );
    try {
      stop();
    } catch (error) {
      fail(error);
    }
  }

  return {
    started,
    session: {
      finish,
      cancel: () => settle(true, () => resolve(empty)),
      result,
    },
    get settled() {
      return state === "settled";
    },
    complete: (value: T) => settle(false, () => resolve(value)),
    fail,
  };
}
