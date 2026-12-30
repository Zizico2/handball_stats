export interface ServerTimeSample {
  offsetMs: number;
  /** The true offset is within this distance: half the round trip. */
  uncertaintyMs: number;
}

export function sampleServerTime(
  serverNowMs: number,
  requestedAtMs: number,
  receivedAtMs: number,
): ServerTimeSample {
  return {
    offsetMs: serverNowMs - (requestedAtMs + receivedAtMs) / 2,
    uncertaintyMs: Math.max(0, receivedAtMs - requestedAtMs) / 2,
  };
}

/**
 * Keeps the most precise sample so slow responses don't make the clock jitter.
 * Samples that can't both be right mean the device clock changed.
 */
export function chooseServerTimeSample(
  current: ServerTimeSample | null,
  next: ServerTimeSample,
): ServerTimeSample {
  if (!current || next.uncertaintyMs <= current.uncertaintyMs) return next;
  const deviceClockChanged =
    Math.abs(next.offsetMs - current.offsetMs) >
    next.uncertaintyMs + current.uncertaintyMs;
  return deviceClockChanged ? next : current;
}

let best: ServerTimeSample | null = null;

export function recordServerTime(sample: ServerTimeSample): void {
  best = chooseServerTimeSample(best, sample);
}

export function getServerNowMs(): number {
  return Math.round(Date.now() + (best?.offsetMs ?? 0));
}
