import type { CustomDnsProtocol, ThroughputPoint } from './types';

export function computeBytesPerSec(bytes: number, durationMs: number): number {
  if (!Number.isFinite(bytes) || !Number.isFinite(durationMs) || bytes <= 0 || durationMs <= 0) {
    return 0;
  }
  return Math.round((bytes / durationMs) * 1000);
}

export function formatBytesPerSec(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s';
  if (bytesPerSec >= 1_048_576) {
    return `${(bytesPerSec / 1_048_576).toFixed(2)} MB/s`;
  }
  if (bytesPerSec >= 1024) {
    return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  }
  return `${Math.round(bytesPerSec)} B/s`;
}

export function appendThroughputPoint(
  history: ThroughputPoint[],
  point: ThroughputPoint,
  maxPoints = 24
): ThroughputPoint[] {
  if (
    !Number.isFinite(point.rxBytesPerSec) ||
    !Number.isFinite(point.txBytesPerSec) ||
    point.rxBytesPerSec < 0 ||
    point.txBytesPerSec < 0
  ) {
    return history;
  }
  const next = [...history, point];
  return next.length > maxPoints ? next.slice(next.length - maxPoints) : next;
}

export function isValidCustomDnsEndpoint(raw: string, protocol: CustomDnsProtocol): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 256) return false;
  if (protocol === 'doh') {
    try {
      const url = new URL(trimmed);
      return url.protocol === 'https:' && Boolean(url.hostname) && url.hostname.includes('.');
    } catch {
      return false;
    }
  }
  // DoT: supports tls://host[:port] or plain hostname[:port]
  const normalized = trimmed.replace(/^tls:\/\//i, '');
  const [hostPart, portPart] = normalized.split(':');
  if (!hostPart || !hostPart.includes('.')) return false;
  if (!/^[a-z0-9.-]+$/i.test(hostPart)) return false;
  if (portPart !== undefined) {
    const p = Number(portPart);
    if (!Number.isInteger(p) || p < 1 || p > 65535) return false;
  }
  return true;
}

export function formatCustomDnsUrl(raw: string, protocol: CustomDnsProtocol): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (protocol === 'dot' && !trimmed.toLowerCase().startsWith('tls://')) {
    return trimmed.includes(':') ? `tls://${trimmed}` : `tls://${trimmed}:853`;
  }
  return trimmed;
}
