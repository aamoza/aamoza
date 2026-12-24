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
    `      - AAMOZA_FRAGMENT=${stack.fragmentEnabled}`,
    `      - AAMOZA_ANTI_406=${stack.anti406Enabled}`,
    `      - AAMOZA_HY2_CC=${stack.hysteria2.congestionControl}`,
    `      - AAMOZA_HY2_UP_MBPS=${stack.hysteria2.upMbps}`,
    `      - AAMOZA_HY2_DOWN_MBPS=${stack.hysteria2.downMbps}`,
    `      - AAMOZA_TUIC_CC=${stack.tuic.congestionControl}`,
    `      - AAMOZA_TUIC_UDP_RELAY=${stack.tuic.udpRelayMode}`,
    `      - AAMOZA_TUIC_ZERO_RTT=${stack.tuic.zeroRttHandshake}`,
    `      - AAMOZA_FORTRESS_MTU=${stack.fortress.mtu}`,
    `      - AAMOZA_FORTRESS_CHUNK=${stack.fortress.fragmentChunkBytes}`,
    `      - AAMOZA_FORTRESS_LANES=${stack.fortress.redundantLanes}`,
    `      - AAMOZA_FORTRESS_MAX_LOSS=${stack.fortress.maxLossPercent}`,
    `      - AAMOZA_DOH_URL=${dohUrl}`,
    `    volumes:`,
    `      - ./aamoza-vpn.yaml:/etc/aamoza/config.yaml:ro`,
    `      - ./data:/var/lib/aamoza`,
  ].join('\n');
}

export const AAMOZA_SOCKS_PORT = 10808;

export const FINGERPRINT_MAP: Record<string, string> = {
  'browser-a': 'chrome',
  'browser-b': 'firefox',
  'browser-c': 'safari',
  random: 'random',
};

function resolveDohUrl(routing: RoutingConfig): string {
  if (routing.dohProvider === 'custom' && routing.customDohUrl.trim()) {
    return formatCustomDnsUrl(routing.customDohUrl, routing.customDnsProtocol);
  }
  const key: Exclude<DohProviderKey, 'custom'> =
    routing.dohProvider === 'google' || routing.dohProvider === 'quad9'
      ? routing.dohProvider
      : 'cloudflare';
  return DOH_ENDPOINTS[key].url;
}

export interface XrayBuildInput {
  profile: ServerProfile;
  mode: AamozaProtocolId;
  stack: HybridStackConfig;
  routing: RoutingConfig;
}

function fragmentEnabledFor(mode: AamozaProtocolId, stack: HybridStackConfig): boolean {
  if (mode === 'fortress' || mode === 'front') return true;
  if (mode === 'edge' || mode === 'dns') return false;
  return stack.fragmentEnabled;
}

function buildStreamSettings(
  profile: ServerProfile,
  mode: AamozaProtocolId,
  stack: HybridStackConfig
): Record<string, unknown> {
  const stream: Record<string, unknown> = {
    network: profile.transport,
  };

  const security = profile.security;
  if (security === 'tls' || security === 'reality') {
    const fp = profile.fingerprint
      ? FINGERPRINT_MAP[profile.fingerprint] || profile.fingerprint
      : FINGERPRINT_MAP[stack.tlsFingerprint] || 'chrome';
    if (security === 'tls') {
      const tlsSettings: Record<string, unknown> = {
        serverName: profile.sni || profile.address,
        allowInsecure: Boolean(profile.allowInsecure),
      };
      if (mode === 'edge') {
        tlsSettings.alpn = ['h2', 'http/1.1'];
      } else if (profile.alpn?.trim()) {
        tlsSettings.alpn = profile.alpn.split(',').map((a) => a.trim()).filter(Boolean);
      }
      tlsSettings.fingerprint = fp;
      stream.security = 'tls';
      stream.tlsSettings = tlsSettings;
    } else {
      stream.security = 'reality';
      stream.realitySettings = {
        serverName: profile.sni || profile.address,
        fingerprint: fp,
        publicKey: profile.publicKey ?? '',
        shortId: profile.shortId ?? '',
        spiderX: profile.spiderX || '/',
      };
    }
  } else {
    stream.security = 'none';
  }

  switch (profile.transport) {
    case 'ws':
      stream.wsSettings = {
        path: profile.path || '/',
        headers: { Host: profile.wsHost || profile.sni || profile.address },
      };
      break;
    case 'grpc':
      stream.grpcSettings = { serviceName: profile.serviceName || '' };
      break;
    case 'http':
    case 'h2':
      stream.httpSettings = {
        path: profile.path || '/',
        host: [profile.wsHost || profile.sni || profile.address],
      };
      break;
    default:
      break;
  }

  if (fragmentEnabledFor(mode, stack) && (security === 'tls' || security === 'reality')) {
    const chunk = Math.max(4, Math.min(200, Math.round(stack.fortress.fragmentChunkBytes || 24)));
    const length = mode === 'fortress' ? `${chunk}-${chunk * 3}` : '100-200';
    stream.sockopt = { dialerProxy: 'fragment-out' };
    stream.fragmentMarker = true;
    return { ...stream, __fragment: { packets: 'tlshello', length, interval: '10-20' } };
  }
  return stream;
}

/**
 * Builds a REAL xray-core JSON configuration consumed by the native engine.
 */
export function buildXrayConfig(input: XrayBuildInput): string {
  const { profile, mode, stack, routing } = input;
  const rawStream = buildStreamSettings(profile, mode, stack);
  const fragment = rawStream.__fragment as
    | { packets: string; length: string; interval: string }
    | undefined;
  const stream: Record<string, unknown> = { ...rawStream };
  delete stream.__fragment;

  let proxyOutbound: Record<string, unknown>;
  switch (profile.protocol) {
    case 'vmess':
      proxyOutbound = {
        tag: 'proxy',
        protocol: 'vmess',
        settings: {
          vnext: [
            {
              address: profile.address,
              port: profile.port,
              users: [
                {
                  id: profile.uuid ?? '',
                  alterId: profile.alterId ?? 0,
                  security: 'auto',
                  level: 0,
                },
              ],
            },
          ],
        },
        streamSettings: stream,
      };
      break;
    case 'trojan':
      proxyOutbound = {
        tag: 'proxy',
        protocol: 'trojan',
        settings: {
          servers: [
            {
              address: profile.address,
              port: profile.port,
              password: profile.password ?? '',
              level: 0,
            },
          ],
        },
        streamSettings: stream,
      };
      break;
    case 'shadowsocks':
      proxyOutbound = {
        tag: 'proxy',
        protocol: 'shadowsocks',
        settings: {
          servers: [
            {
              address: profile.address,
              port: profile.port,
              method: profile.method ?? 'aes-256-gcm',
              password: profile.password ?? '',
              uot: true,
              level: 0,
            },
          ],
        },
      };
      break;
    case 'vless':
    default:
      proxyOutbound = {
        tag: 'proxy',
        protocol: 'vless',
        settings: {
          vnext: [
            {
              address: profile.address,
              port: profile.port,
              users: [
                {
                  id: profile.uuid ?? '',
                  encryption: 'none',
                  flow: profile.flow || '',
                  level: 0,
                },
              ],
            },
          ],
        },
        streamSettings: stream,
      };
      break;
  }

  const outbounds: Array<Record<string, unknown>> = [proxyOutbound];
  if (fragment) {
    outbounds.push({
      tag: 'fragment-out',
      protocol: 'freedom',
      settings: { fragment },
    });
  }
  outbounds.push({ tag: 'direct', protocol: 'freedom', settings: {} });
  outbounds.push({ tag: 'block', protocol: 'blackhole', settings: {} });

  const dohUrl = resolveDohUrl(routing);
  const dns: Record<string, unknown> = {
    servers: [dohUrl],
    queryStrategy:
      routing.ipv6Mode === 'prefer-v4' ? 'UseIPv4' : routing.ipv6Mode === 'dual' ? 'UseIP' : '',
  };
  if (!routing.antiLeakDns) {
    (dns.servers as string[]).push('8.8.8.8', '1.1.1.1');
  }
  if (dns.queryStrategy === '') delete dns.queryStrategy;

  const rules: Array<Record<string, unknown>> = [];
  if (routing.mode !== 'global') {
    if (routing.bypassDomains.length > 0) {
      rules.push({ type: 'field', domain: routing.bypassDomains, outboundTag: 'direct' });
    }
    if (routing.bypassCidrs.length > 0) {
      rules.push({ type: 'field', ip: routing.bypassCidrs, outboundTag: 'direct' });
    }
  }
  // Route DNS traffic through the tunnel explicitly (anti-leak).
  rules.push({ type: 'field', port: 53, network: 'udp,tcp', outboundTag: 'proxy' });

  const config = {
    log: { loglevel: 'warning' },
    dns,
    routing: {
      domainStrategy:
        routing.ipv6Mode === 'prefer-v4'
          ? 'IPIfNonMatch'
          : routing.ipv6Mode === 'dual'
          ? 'UseIP'
          : 'AsIs',
      rules,
    },
    inbounds: [
      {
        tag: 'socks-in',
        listen: '127.0.0.1',
        port: AAMOZA_SOCKS_PORT,
        protocol: 'socks',
        settings: { auth: 'noauth', udp: true, ip: '127.0.0.1' },
        sniffing: { enabled: true, destOverride: ['http', 'tls', 'quic'] },
      },
    ],
    outbounds,
  };

  return JSON.stringify(config, null, 2);
}

export const AAMOZA_CORE_MODULES: Array<{
  id: string;
  filename: string;
  titleFa: string;
  titleEn: string;
  code: string;
}> = [
  {
    id: 'cascade',
    filename: 'internal/aamoza/cascade.go',
    titleFa: 'هسته ترکیبی Aamoza Cascade',
    titleEn: 'Aamoza Cascade Core',
    code: `package aamoza

import (
\t"context"
\t"errors"
\t"net"
\t"time"
)

type Lane struct {
\tName string
\tAddr string
}

// SelectHealthyLane returns the fastest reachable Aamoza transport lane.
func SelectHealthyLane(ctx context.Context, lanes []Lane, timeout time.Duration) (Lane, error) {
\td := net.Dialer{Timeout: timeout}
\tfor _, lane := range lanes {
\t\tconn, err := d.DialContext(ctx, "tcp", lane.Addr)
\t\tif err == nil {
\t\t\t_ = conn.Close()
\t\t\treturn lane, nil
\t\t}
\t}
\treturn Lane{}, errors.New("no healthy Aamoza lane found")
}

func DefaultLanes() []Lane {
\treturn []Lane{
\t\t{Name: "aamoza-edge", Addr: "127.0.0.1:10811"},
\t\t{Name: "aamoza-front", Addr: "127.0.0.1:10812"},
\t\t{Name: "aamoza-dns", Addr: "127.0.0.1:10813"},
\t}
}`,
  },
  {
    id: 'scanner',
    filename: 'internal/aamoza/cdn_scanner.go',
    titleFa: 'اسکنر هم‌زمان CDN و پورت',
    titleEn: 'Concurrent CDN & Port Scanner',
    code: `package aamoza

import (
\t"context"
\t"net"
\t"sort"
\t"sync"
\t"time"
)

type Candidate struct {
\tHost string
\tPort string
\tRTT  time.Duration
\tOK   bool
}

func ScanMatrix(ctx context.Context, targets []Candidate, workers int) []Candidate {
\tif workers < 1 {
\t\tworkers = 8
\t}
\tsem := make(chan struct{}, workers)
\tvar wg sync.WaitGroup
\tvar mu sync.Mutex
\tout := make([]Candidate, 0, len(targets))

\tfor _, t := range targets {
\t\tt := t
\t\twg.Add(1)
\t\tgo func() {
\t\t\tdefer wg.Done()
\t\t\tsem <- struct{}{}
\t\t\tdefer func() { <-sem }()

\t\t\tstart := time.Now()
\t\t\td := net.Dialer{Timeout: 3 * time.Second}
\t\t\tconn, err := d.DialContext(ctx, "tcp", net.JoinHostPort(t.Host, t.Port))
\t\t\tif err == nil {
\t\t\t\t_ = conn.Close()
\t\t\t\tt.OK = true
\t\t\t\tt.RTT = time.Since(start)
\t\t\t}
\t\t\tmu.Lock()
\t\t\tout = append(out, t)
\t\t\tmu.Unlock()
\t\t}()
\t}
\twg.Wait()

\tsort.Slice(out, func(i, j int) bool {
\t\tif out[i].OK != out[j].OK {
\t\t\treturn out[i].OK
\t\t}
\t\treturn out[i].RTT < out[j].RTT
\t})
\treturn out
}`,
  },
  {
    id: 'probe',
    filename: 'internal/aamoza/https_probe.go',
    titleFa: 'پروب HTTPS و تشخیص چالش 406',
    titleEn: 'HTTPS Probe & 406 Detector',
    code: `package aamoza

import (
\t"context"
\t"crypto/tls"
\t"net"
\t"net/http"
\t"time"
)

func ProbeHTTPS(ctx context.Context, cdnHost, sni string, port string) (int, time.Duration, error) {
\tstart := time.Now()
\taddr := net.JoinHostPort(cdnHost, port)
\td := &net.Dialer{Timeout: 3 * time.Second}
\ttr := &http.Transport{
\t\tDialContext: func(c context.Context, network, _ string) (net.Conn, error) {
\t\t\treturn d.DialContext(c, network, addr)
\t\t},
\t\tTLSClientConfig: &tls.Config{ServerName: sni, MinVersion: tls.VersionTLS12},
\t}
\tdefer tr.CloseIdleConnections()

\tclient := &http.Client{Transport: tr, Timeout: 4 * time.Second}
\treq, _ := http.NewRequestWithContext(ctx, http.MethodHead, "https://"+sni+"/", nil)
\treq.Header.Set("User-Agent", "AamozaVPN/3.0")
\tresp, err := client.Do(req)
\tif err != nil {
\t\treturn 0, 0, err
\t}
\t_ = resp.Body.Close()
\treturn resp.StatusCode, time.Since(start), nil
}`,
  },
  {
    id: 'fortress',
    filename: 'internal/aamoza/fortress.go',
    titleFa: 'هسته فوق‌مقاوم Aamoza Fortress',
    titleEn: 'Aamoza Fortress Survival Core',
    code: `package aamoza

import (
\t"context"
\t"errors"
\t"net"
\t"sync"
\t"time"
)

// FortressConfig prioritizes survival and low packet loss over raw throughput.
type FortressConfig struct {
\tMTU                int
\tFragmentChunkBytes int
\tRedundantLanes     int
\tKeepalive          time.Duration
\tRetryBudget        int
\tMaxLossPercent     int
\tStrictHTTP11       bool
}

// DialFortress races redundant lanes with exponential backoff and selects the
// first surviving TCP connection under severe network degradation.
func DialFortress(ctx context.Context, candidates []string, cfg FortressConfig) (net.Conn, string, error) {
\tif len(candidates) == 0 {
\t\treturn nil, "", errors.New("fortress: no candidates supplied")
\t}
\tattempts := cfg.RetryBudget
\tif attempts < 1 {
\t\tattempts = 3
\t}
\tbackoff := 250 * time.Millisecond
\tfor attempt := 0; attempt < attempts; attempt++ {
\t\tconn, addr, err := raceFortressLanes(ctx, candidates, cfg.RedundantLanes)
\t\tif err == nil {
\t\t\treturn conn, addr, nil
\t\t}
\t\tselect {
\t\tcase <-ctx.Done():
\t\t\treturn nil, "", ctx.Err()
\t\tcase <-time.After(backoff):
\t\t\tbackoff *= 2
\t\t}
\t}
\treturn nil, "", errors.New("fortress: all redundant lanes exhausted")
}

func raceFortressLanes(ctx context.Context, candidates []string, maxLanes int) (net.Conn, string, error) {
\tif maxLanes < 1 || maxLanes > len(candidates) {
\t\tmaxLanes = len(candidates)
\t}
\tctx, cancel := context.WithCancel(ctx)
\tdefer cancel()
\ttype result struct {
\t\tconn net.Conn
\t\taddr string
\t\terr  error
\t}
\tch := make(chan result, maxLanes)
\tvar wg sync.WaitGroup
\tfor i := 0; i < maxLanes; i++ {
\t\taddr := candidates[i]
\t\twg.Add(1)
\t\tgo func(target string) {
\t\t\tdefer wg.Done()
\t\t\td := net.Dialer{Timeout: 4 * time.Second, KeepAlive: 8 * time.Second}
\t\t\tconn, err := d.DialContext(ctx, "tcp", target)
\t\t\tch <- result{conn: conn, addr: target, err: err}
\t\t}(addr)
\t}
\tgo func() {
\t\twg.Wait()
\t\tclose(ch)
\t}()
\tfor res := range ch {
\t\tif res.err == nil {
\t\t\tcancel()
\t\t\treturn res.conn, res.addr, nil
\t\t}
\t}
\treturn nil, "", errors.New("fortress: lane race failed")
}`,
  },
];
