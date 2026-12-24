import type { AamozaProtocolId, ProbeResult, ProbeStatus } from './types';

export function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return true;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;

  const [a, b] = nums;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

export function isPrivateOrReservedIpv6(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip.includes(':')) return true;
  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
  if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
    return true;
  }
  if (ip.startsWith('ff')) return true;
  if (ip.startsWith('::ffff:')) {
    return isPrivateOrReservedIpv4(ip.slice('::ffff:'.length));
  }
  return false;
}

export function isIpv4Literal(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host.trim());
}

export function isIpv6Literal(host: string): boolean {
  const cleaned = host.trim().replace(/^\[|\]$/g, '');
  return cleaned.includes(':') && /^[0-9a-fA-F:.]+$/.test(cleaned);
}

export function isValidPublicHostInput(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host.length > 253) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }
  if (isIpv4Literal(host)) return !isPrivateOrReservedIpv4(host);
  if (isIpv6Literal(host)) return !isPrivateOrReservedIpv6(host);
  const labels = host.split('.');
  if (labels.length < 2) return false;
  return labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

export function isValidDomainName(rawDomain: string): boolean {
  const domain = rawDomain.trim().toLowerCase();
  if (!domain || domain.length > 253) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  return labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

export function isValidCidr(rawCidr: string): boolean {
  const trimmed = rawCidr.trim();
  const [ip, prefixStr] = trimmed.split('/');
  if (!ip || prefixStr === undefined) return false;
  const prefix = Number(prefixStr);
  if (!Number.isInteger(prefix)) return false;
  if (isIpv4Literal(ip)) {
    const nums = ip.split('.').map(Number);
    if (nums.some((n) => n < 0 || n > 255)) return false;
    return prefix >= 0 && prefix <= 32;
  }
  if (isIpv6Literal(ip)) {
    return prefix >= 0 && prefix <= 128;
  }
  return false;
}

export function clampPort(port: number | undefined, fallback = 443): number {
  if (!port || !Number.isInteger(port) || port < 1 || port > 65535) return fallback;
  return port;
}

export function clampMtu(mtu: number | undefined, fallback = 1280): number {
  if (!mtu || !Number.isFinite(mtu)) return fallback;
  return Math.max(1200, Math.min(1500, Math.round(mtu)));
}

export function classifyHttpStatus(httpCode: number | null): {
  status: ProbeStatus;
  challengeDetected: boolean;
} {
  if (httpCode === null) return { status: 'error', challengeDetected: false };
  if (httpCode === 406 || httpCode === 429 || httpCode === 503) {
    return { status: 'challenge', challengeDetected: true };
  }
  if (httpCode >= 200 && httpCode < 400) {
    return { status: 'healthy', challengeDetected: false };
  }
  if (httpCode === 403 || httpCode === 401 || httpCode === 404 || httpCode === 400) {
    return { status: 'challenge', challengeDetected: httpCode === 403 };
  }
  return { status: 'error', challengeDetected: false };
}

const STATUS_WEIGHT: Record<ProbeStatus, number> = {
  healthy: 0,
  challenge: 1,
  blocked: 2,
  timeout: 3,
  error: 4,
};

export function rankProbeResults(results: ProbeResult[]): ProbeResult[] {
  return [...results].sort((a, b) => {
    const wa = STATUS_WEIGHT[a.status];
    const wb = STATUS_WEIGHT[b.status];
    if (wa !== wb) return wa - wb;
    const ra = a.rttMs ?? Number.POSITIVE_INFINITY;
    const rb = b.rttMs ?? Number.POSITIVE_INFINITY;
    if (ra !== rb) return ra - rb;
    return a.label.localeCompare(b.label);
  });
}

export function selectBestEndpoint(results: ProbeResult[]): ProbeResult | null {
  const ranked = rankProbeResults(results);
  return ranked.find((r) => r.status === 'healthy' && r.rttMs !== null) ?? ranked[0] ?? null;
}

export function buildAamozaUri(params: {
  name: string;
  host: string;
  port: number;
  sni: string;
  protocol: AamozaProtocolId;
  mtu: number;
  fragment: boolean;
  anti406: boolean;
}): string {
  const q = new URLSearchParams({
    proto: params.protocol,
    sni: params.sni,
    mtu: String(clampMtu(params.mtu)),
    frag: params.fragment ? '1' : '0',
    a406: params.anti406 ? '1' : '0',
  });
  return `aamoza://${params.host}:${clampPort(params.port)}?${q.toString()}#${encodeURIComponent(
    params.name
  )}`;
}

export interface ParsedAamozaUri {
  valid: boolean;
  error?: string;
  name?: string;
  host?: string;
  port?: number;
  sni?: string;
  protocol?: AamozaProtocolId;
  mtu?: number;
}

export function parseAamozaUri(rawUri: string): ParsedAamozaUri {
  const trimmed = rawUri.trim();
  if (!trimmed) return { valid: false, error: 'لینک خالی است.' };
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { valid: false, error: 'فرمت لینک نامعتبر است.' };
  }
  const scheme = url.protocol.replace(/:$/, '').toLowerCase();
  if (!['aamoza', 'socks5', 'http', 'https'].includes(scheme)) {
    return {
      valid: false,
      error: 'فقط لینک‌های aamoza://، socks5://، http:// و https:// پشتیبانی می‌شوند.',
    };
  }
  const host = url.hostname;
  if (!host) return { valid: false, error: 'آدرس میزبان نامعتبر است.' };
  const port = clampPort(
    url.port ? Number(url.port) : scheme === 'http' ? 80 : 443,
    443
  );
  const rawProto = (url.searchParams.get('proto') || 'cascade').toLowerCase();
  const protocol: AamozaProtocolId =
    rawProto === 'edge' || rawProto === 'front' || rawProto === 'dns' || rawProto === 'fortress'
      ? rawProto
      : 'cascade';
  return {
    valid: true,
    name: url.hash ? decodeURIComponent(url.hash.slice(1)) : `Aamoza · ${host}:${port}`,
    host,
    port,
    sni: url.searchParams.get('sni') || host,
    protocol,
    mtu: clampMtu(Number(url.searchParams.get('mtu')) || 1280),
  };
}
