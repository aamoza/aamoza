import type { CdnEndpoint, CdnProvider } from './types';
import { isValidPublicHostInput } from './network';

export const AVAILABLE_PORTS = [443, 2053, 2083, 2087, 2096, 8443, 80, 8080] as const;

export const BUILTIN_CDN_POOL: CdnEndpoint[] = [
  // Cloudflare Anycast Edge
  { id: 'cdn-cf-1', label: 'CF Edge 01', host: '1.1.1.1', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },
  { id: 'cdn-cf-2', label: 'CF Edge 02', host: '1.0.0.1', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },
  { id: 'cdn-cf-3', label: 'CF Edge 03', host: '104.16.132.229', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },
  { id: 'cdn-cf-4', label: 'CF Edge 04', host: '104.16.133.229', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },
  { id: 'cdn-cf-5', label: 'CF Edge 05', host: '162.159.135.42', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },
  { id: 'cdn-cf-6', label: 'CF Edge 06', host: '162.159.136.42', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },
  { id: 'cdn-cf-7', label: 'CF Edge 07', host: '172.64.155.1', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },
  { id: 'cdn-cf-8', label: 'CF Edge 08', host: '104.18.32.7', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },
  { id: 'cdn-cf-9', label: 'CF Domain', host: 'www.cloudflare.com', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },
  { id: 'cdn-cf-10', label: 'CF Speed', host: 'speed.cloudflare.com', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },
  { id: 'cdn-cf-11', label: 'CF DoH Host', host: 'cloudflare-dns.com', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },
  { id: 'cdn-cf-12', label: 'CF Workers', host: 'workers.dev', provider: 'Cloudflare', defaultPort: 443, supportsTls: true },

  // Fastly Anycast Edge
  { id: 'cdn-fs-1', label: 'Fastly Edge 01', host: 'www.fastly.com', provider: 'Fastly', defaultPort: 443, supportsTls: true },
  { id: 'cdn-fs-2', label: 'Fastly Edge 02', host: '151.101.1.140', provider: 'Fastly', defaultPort: 443, supportsTls: true },
  { id: 'cdn-fs-3', label: 'Fastly Edge 03', host: '151.101.65.140', provider: 'Fastly', defaultPort: 443, supportsTls: true },
  { id: 'cdn-fs-4', label: 'Fastly Edge 04', host: '151.101.129.140', provider: 'Fastly', defaultPort: 443, supportsTls: true },
  { id: 'cdn-fs-5', label: 'Fastly Edge 05', host: '151.101.193.140', provider: 'Fastly', defaultPort: 443, supportsTls: true },
  { id: 'cdn-fs-6', label: 'Fastly Edge 06', host: '151.101.1.57', provider: 'Fastly', defaultPort: 443, supportsTls: true },
  { id: 'cdn-fs-7', label: 'Fastly Edge 07', host: '151.101.65.57', provider: 'Fastly', defaultPort: 443, supportsTls: true },
  { id: 'cdn-fs-8', label: 'Fastly jsDelivr', host: 'cdn.jsdelivr.net', provider: 'Fastly', defaultPort: 443, supportsTls: true },

  // Gcore Edge
  { id: 'cdn-gc-1', label: 'Gcore Edge 01', host: 'gcore.com', provider: 'Gcore', defaultPort: 443, supportsTls: true },
  { id: 'cdn-gc-2', label: 'Gcore Edge 02', host: '92.223.80.1', provider: 'Gcore', defaultPort: 443, supportsTls: true },

  // Bunny CDN
  { id: 'cdn-bn-1', label: 'Bunny Edge 01', host: 'bunny.net', provider: 'Bunny', defaultPort: 443, supportsTls: true },
  { id: 'cdn-bn-2', label: 'Bunny Edge 02', host: 'cdn.bunny.net', provider: 'Bunny', defaultPort: 443, supportsTls: true },

  // CloudFront / Akamai
  { id: 'cdn-af-1', label: 'CloudFront 01', host: 'd1.awsstatic.com', provider: 'CloudFront', defaultPort: 443, supportsTls: true },
  { id: 'cdn-af-2', label: 'CloudFront 02', host: 'aws.amazon.com', provider: 'CloudFront', defaultPort: 443, supportsTls: true },
  { id: 'cdn-ak-1', label: 'Akamai Edge 01', host: 'www.akamai.com', provider: 'Akamai', defaultPort: 443, supportsTls: true },
  { id: 'cdn-ak-2', label: 'Akamai Edge 02', host: 'www.microsoft.com', provider: 'Akamai', defaultPort: 443, supportsTls: true },

  // Google & Quad9 Public Anycast
  { id: 'cdn-gg-1', label: 'Google DNS 01', host: '8.8.8.8', provider: 'Google', defaultPort: 443, supportsTls: true },
  { id: 'cdn-gg-2', label: 'Google DNS 02', host: '8.8.4.4', provider: 'Google', defaultPort: 443, supportsTls: true },
  { id: 'cdn-gg-3', label: 'Google DoH', host: 'dns.google', provider: 'Google', defaultPort: 443, supportsTls: true },
  { id: 'cdn-q9-1', label: 'Quad9 Edge', host: '9.9.9.9', provider: 'Quad9', defaultPort: 443, supportsTls: true },
];

export const CDN_PROVIDERS: Array<CdnProvider | 'All'> = [
  'All',
  'Cloudflare',
  'Fastly',
  'Gcore',
  'Bunny',
  'CloudFront',
  'Akamai',
  'Google',
  'Quad9',
  'Custom',
];

/**
 * Generates scan targets combining selected CDN hosts with selected ports,
 * capped safely so the browser sends manageable chunks to the server scanner.
 */
export function buildCdnPortMatrix(
  cdns: CdnEndpoint[],
  ports: number[],
  maxTotal = 48
): Array<{ id: string; label: string; host: string; port: number; path: string }> {
  const safePorts = ports.length > 0 ? ports : [443];
  const matrix: Array<{ id: string; label: string; host: string; port: number; path: string }> = [];
  for (const cdn of cdns) {
    for (const port of safePorts) {
      if (matrix.length >= maxTotal) return matrix;
      matrix.push({
        id: `${cdn.host}:${port}`,
        label: `${cdn.label} · ${port}`,
        host: cdn.host,
        port,
        path: '/',
      });
    }
  }
  return matrix;
}

/**
 * Parses a multi-line or comma-separated bulk list of custom CDN IPs or domains,
 * filtering out invalid, duplicate, or private/reserved entries.
 */
export function parseBulkCdnList(raw: string): CdnEndpoint[] {
  const tokens = raw
    .split(/[\r\n,;|\s]+/)
    .map((s) => s.trim().replace(/^https?:\/\//i, '').split('/')[0])
    .filter(Boolean);

  const seen = new Set<string>();
  const added: CdnEndpoint[] = [];
  for (const token of tokens) {
    const [hostPart, portPart] = token.split(':');
    const host = (hostPart || '').toLowerCase();
    if (!host || seen.has(host) || !isValidPublicHostInput(host)) continue;
    const parsedPort = portPart ? Number(portPart) : 443;
    const port =
      Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : 443;
    seen.add(host);
    added.push({
      id: `custom-${host}`,
      label: host,
      host,
      provider: 'Custom',
      defaultPort: port,
      supportsTls: port !== 80 && port !== 8080,
      custom: true,
    });
  }
  return added;
}
