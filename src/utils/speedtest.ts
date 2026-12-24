import type { LatencyPoint } from './types';

export interface LatencyStats {
  avgMs: number;
  minMs: number;
  maxMs: number;
  jitterMs: number;
}

export function computeMbps(bytes: number, durationMs: number): number {
  if (!Number.isFinite(bytes) || !Number.isFinite(durationMs) || bytes <= 0 || durationMs <= 0) {
    return 0;
  }
  const bitsPerSecond = (bytes * 8) / (durationMs / 1000);
  const mbps = bitsPerSecond / 1_000_000;
  if (mbps >= 100) return Math.round(mbps * 10) / 10;
  return Math.round(mbps * 100) / 100;
}

export function computeLatencyStats(samples: number[]): LatencyStats {
  const valid = samples.filter((n) => Number.isFinite(n) && n >= 0);
  if (valid.length === 0) {
    return { avgMs: 0, minMs: 0, maxMs: 0, jitterMs: 0 };
  }
  const sum = valid.reduce((acc, v) => acc + v, 0);
  const avgMs = Math.round(sum / valid.length);
  const minMs = Math.round(Math.min(...valid));
  const maxMs = Math.round(Math.max(...valid));

  let jitterMs = 0;
  if (valid.length >= 2) {
    let diffSum = 0;
    for (let i = 1; i < valid.length; i++) {
      diffSum += Math.abs(valid[i] - valid[i - 1]);
    }
    jitterMs = Math.round(diffSum / (valid.length - 1));
  }

  return { avgMs, minMs, maxMs, jitterMs };
}

export function computePacketLossPercent(history: LatencyPoint[]): number {
  if (history.length === 0) return 0;
  const failedCount = history.filter((p) => p.failed === true || p.rttMs === null).length;
  return Math.round((failedCount / history.length) * 100);
}

export function appendLatencyPoint(
  history: LatencyPoint[],
  point: LatencyPoint,
  maxPoints = 24
): LatencyPoint[] {
  if (!point.failed && (point.rttMs === null || !Number.isFinite(point.rttMs) || point.rttMs < 0)) {
    return history;
  }
  const next = [...history, point];
  return next.length > maxPoints ? next.slice(next.length - maxPoints) : next;
}

export function formatTimeLabel(date = new Date()): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function clampBandwidthMbps(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(1, Math.min(2000, Math.round(value)));
}

export function clampIntervalSec(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}
