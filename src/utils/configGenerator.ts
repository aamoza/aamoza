import { formatCustomDnsUrl } from './throughput';
import type {
  AamozaProtocolId,
  CustomDnsProtocol,
  DohProviderKey,
  HybridStackConfig,
  ProbeResult,
  RoutingConfig,
  ServerNode,
  ServerProfile,
} from './types';

export const DOH_ENDPOINTS: Record<Exclude<DohProviderKey, 'custom'>, { label: string; url: string }> = {
  cloudflare: { label: 'Primary DoH (1.1.1.1)', url: 'https://cloudflare-dns.com/dns-query' },
  google: { label: 'Secondary DoH (8.8.8.8)', url: 'https://dns.google/resolve' },
  quad9: { label: 'Privacy DoH (9.9.9.9)', url: 'https://dns.quad9.net:5053/dns-query' },
};

function resolveActiveDnsUrl(routing: RoutingConfig): string {
  if (routing.dohProvider === 'custom' && routing.customDohUrl.trim()) {
    return formatCustomDnsUrl(routing.customDohUrl, routing.customDnsProtocol);
  }
  const key: Exclude<DohProviderKey, 'custom'> =
    routing.dohProvider === 'google' || routing.dohProvider === 'quad9'
      ? routing.dohProvider
      : 'cloudflare';
  return routing.customDohUrl.trim() || DOH_ENDPOINTS[key].url;
}

export interface AamozaConfigPayload {
  app: 'Aamoza VPN';
  schemaVersion: 3;
  generatedAt: string;
  accountRequired: false;
  server: {
    id: string;
    country: string;
    city: string;
    host: string;
  };
  endpoint: {
    cdnHost: string;
    port: number;
    sni: string;
    protocol: AamozaProtocolId;
  };
  layers: HybridStackConfig;
  dns: {
    provider: DohProviderKey;
    protocol: CustomDnsProtocol;
    url: string;
    antiLeak: boolean;
    ipv6Mode: string;
  };
  routing: {
    mode: string;
    bypassDomains: string[];
    bypassCidrs: string[];
    bypassApps: string[];
  };
  verifiedPool: Array<{
    host: string;
    ip: string | null;
    port: number;
    rttMs: number | null;
    status: string;
  }>;
}

export function buildConfigPayload(
  server: ServerNode,
  cdnHost: string,
  port: number,
  protocol: AamozaProtocolId,
  stack: HybridStackConfig,
  routing: RoutingConfig,
  verifiedResults: ProbeResult[]
): AamozaConfigPayload {
  const topPool = verifiedResults
    .filter((r) => r.status === 'healthy' || r.status === 'challenge')
    .sort((a, b) => (a.rttMs ?? 99999) - (b.rttMs ?? 99999))
    .slice(0, 12);

  return {
    app: 'Aamoza VPN',
    schemaVersion: 3,
    generatedAt: new Date().toISOString(),
    accountRequired: false,
    server: {
      id: server.id,
      country: server.countryEn,
      city: server.cityEn,
      host: server.host,
    },
    endpoint: {
      cdnHost,
      port,
      sni: stack.customSni.trim() || server.host,
      protocol,
    },
    layers: stack,
    dns: {
      provider: routing.dohProvider,
      protocol: routing.dohProvider === 'custom' ? routing.customDnsProtocol : 'doh',
      url: resolveActiveDnsUrl(routing),
      antiLeak: routing.antiLeakDns,
      ipv6Mode: routing.ipv6Mode,
    },
    routing: {
      mode: routing.mode,
      bypassDomains: routing.bypassDomains,
      bypassCidrs: routing.bypassCidrs,
      bypassApps: routing.bypassApps,
    },
    verifiedPool: topPool.map((r) => ({
      host: r.host,
      ip: r.resolvedIp,
      port: r.port,
      rttMs: r.rttMs,
      status: r.status,
    })),
  };
}

export function generateJsonConfig(
  server: ServerNode,
  cdnHost: string,
  port: number,
  protocol: AamozaProtocolId,
  stack: HybridStackConfig,
  routing: RoutingConfig,
  verifiedResults: ProbeResult[]
): string {
  return JSON.stringify(
    buildConfigPayload(server, cdnHost, port, protocol, stack, routing, verifiedResults),
    null,
    2
  );
}

function yamlList(items: string[], indent: string): string {
  if (items.length === 0) return ' []';
  return '\n' + items.map((i) => `${indent}- "${i.replace(/"/g, '\\"')}"`).join('\n');
}

export function generateYamlConfig(
  server: ServerNode,
  cdnHost: string,
  port: number,
  protocol: AamozaProtocolId,
  stack: HybridStackConfig,
  routing: RoutingConfig,
  verifiedResults: ProbeResult[]
): string {
  const p = buildConfigPayload(server, cdnHost, port, protocol, stack, routing, verifiedResults);
  const poolText =
    p.verifiedPool.length === 0
      ? ' []'
      : '\n' +
        p.verifiedPool
          .map(
            (n) =>
              `  - host: "${n.host}"\n    ip: "${n.ip ?? ''}"\n    port: ${n.port}\n    rtt_ms: ${n.rttMs ?? 0}`
          )
          .join('\n');

  return [
    `app: "Aamoza VPN"`,
    `schema_version: 3`,
    `account_required: false`,
    `server:`,
    `  id: "${p.server.id}"`,
    `  country: "${p.server.country}"`,
    `  city: "${p.server.city}"`,
    `endpoint:`,
    `  cdn_host: "${p.endpoint.cdnHost}"`,
    `  port: ${p.endpoint.port}`,
    `  sni: "${p.endpoint.sni}"`,
    `  protocol: "${p.endpoint.protocol}"`,
    `layers:`,
    `  edge_enabled: ${p.layers.edgeEnabled}`,
    `  front_enabled: ${p.layers.frontEnabled}`,
    `  dns_tunnel_enabled: ${p.layers.dnsTunnelEnabled}`,
    `  fragment_enabled: ${p.layers.fragmentEnabled}`,
    `  anti_406_enabled: ${p.layers.anti406Enabled}`,
    `  multipath_dns: ${p.layers.multipathDns}`,
    `  auto_failover: ${p.layers.autoFailover}`,
    `  mtu: ${p.layers.mtu}`,
    `  protocol_order:${yamlList(p.layers.protocolOrder, '    ')}`,
    `  tls_fingerprint: "${p.layers.tlsFingerprint}"`,
    `  hysteria2:`,
    `    enabled: ${p.layers.hysteria2.enabled}`,
    `    congestion_control: "${p.layers.hysteria2.congestionControl}"`,
    `    up_mbps: ${p.layers.hysteria2.upMbps}`,
    `    down_mbps: ${p.layers.hysteria2.downMbps}`,
    `    obfs_type: "${p.layers.hysteria2.obfsType}"`,
    `    hop_interval_sec: ${p.layers.hysteria2.hopIntervalSec}`,
    `  tuic:`,
    `    enabled: ${p.layers.tuic.enabled}`,
    `    congestion_control: "${p.layers.tuic.congestionControl}"`,
    `    udp_relay_mode: "${p.layers.tuic.udpRelayMode}"`,
    `    zero_rtt_handshake: ${p.layers.tuic.zeroRttHandshake}`,
    `    heartbeat_sec: ${p.layers.tuic.heartbeatSec}`,
    `    alpn: "${p.layers.tuic.alpn}"`,
    `  fortress:`,
    `    mtu: ${p.layers.fortress.mtu}`,
    `    fragment_chunk_bytes: ${p.layers.fortress.fragmentChunkBytes}`,
    `    redundant_lanes: ${p.layers.fortress.redundantLanes}`,
    `    keepalive_sec: ${p.layers.fortress.keepaliveSec}`,
    `    retry_budget: ${p.layers.fortress.retryBudget}`,
    `    max_loss_percent: ${p.layers.fortress.maxLossPercent}`,
    `    strict_http11: ${p.layers.fortress.strictHttp11}`,
    `    dns_fallback_first: ${p.layers.fortress.dnsFallbackFirst}`,
    `    auto_switch_on_loss: ${p.layers.fortress.autoSwitchOnLoss}`,
    `dns:`,
    `  provider: "${p.dns.provider}"`,
    `  protocol: "${p.dns.protocol}"`,
    `  url: "${p.dns.url}"`,
    `  anti_leak: ${p.dns.antiLeak}`,
    `  ipv6_mode: "${p.dns.ipv6Mode}"`,
    `routing:`,
    `  mode: "${p.routing.mode}"`,
    `  bypass_domains:${yamlList(p.routing.bypassDomains, '    ')}`,
    `  bypass_cidrs:${yamlList(p.routing.bypassCidrs, '    ')}`,
    `  bypass_apps:${yamlList(p.routing.bypassApps, '    ')}`,
    `verified_pool:${poolText}`,
  ].join('\n');
}

export function generateDockerCompose(
  server: ServerNode,
  cdnHost: string,
  port: number,
  protocol: AamozaProtocolId,
  stack: HybridStackConfig,
  routing: RoutingConfig
): string {
  const dohUrl = resolveActiveDnsUrl(routing);
  return [
    `services:`,
    `  aamoza-core:`,
    `    image: ghcr.io/aamoza-vpn/aamoza-core:latest`,
    `    container_name: aamoza-core`,
    `    restart: unless-stopped`,
    `    ports:`,
    `      - "10808:10808"`,
    `      - "10809:10809"`,
    `      - "9090:9090"`,
    `    environment:`,
    `      - AAMOZA_SERVER=${server.id}`,
    `      - AAMOZA_CDN_HOST=${cdnHost}`,
    `      - AAMOZA_PORT=${port}`,
    `      - AAMOZA_PROTOCOL=${protocol}`,
    `      - AAMOZA_MTU=${stack.mtu}`,
    `      - AAMOZA_PROTOCOLS=${stack.protocolOrder.join(',')}`,