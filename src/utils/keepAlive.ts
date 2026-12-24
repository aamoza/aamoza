import type { BackoffStrategy, KeepAliveConfig } from './types';

export function computeReconnectDelayMs(
  strategy: BackoffStrategy,
  attempt: number,
  baseDelaySec: number,
  maxDelaySec = 60
): number {
  const safeBase = Number.isFinite(baseDelaySec) ? Math.max(1, Math.min(30, baseDelaySec)) : 2;
  const safeAttempt = Math.max(1, Math.floor(attempt));
  let seconds = safeBase;

  if (strategy === 'linear') {
    seconds = safeBase * safeAttempt;
  } else if (strategy === 'exponential') {
    seconds = safeBase * Math.pow(2, safeAttempt - 1);
  }

  return Math.round(Math.min(maxDelaySec, seconds) * 1000);
}

export function resolveKeepAliveIntervalMs(
  config: KeepAliveConfig,
  isFortress: boolean
): number {
  const clampedSec = Number.isFinite(config.intervalSec)
    ? Math.max(3, Math.min(60, Math.round(config.intervalSec)))
    : 5;
  if (isFortress) {
    return Math.min(clampedSec, 3) * 1000;
  }
  return clampedSec * 1000;
}

export function formatBackoffSchedule(
  strategy: BackoffStrategy,
  baseDelaySec: number,
  maxRetries: number
): string[] {
  const count = Math.max(1, Math.min(6, Math.floor(maxRetries)));
  const out: string[] = [];
  for (let i = 1; i <= count; i += 1) {
    const ms = computeReconnectDelayMs(strategy, i, baseDelaySec);
    out.push(`${Math.round(ms / 1000)}s`);
  }
  return out;
}
