import type { HybridStackConfig, KeepAliveConfig, RoutingConfig, UiPreferences } from './types';

export const DEFAULT_HYBRID_STACK: HybridStackConfig = {
  edgeEnabled: true,
  frontEnabled: true,
  dnsTunnelEnabled: true,
  fragmentEnabled: true,
  anti406Enabled: true,
  multipathDns: true,
  silentRefresh: true,
  autoFailover: true,
  upstreamProxy: '',
  customSni: '',
  mtu: 1280,
  protocolOrder: ['h2', 'h1.1', 'h3'],
  tlsFingerprint: 'browser-a',
  hysteria2: {
    enabled: true,
    congestionControl: 'brutal',
    upMbps: 50,
    downMbps: 150,
    obfsType: 'salamander',
    hopIntervalSec: 30,
  },
  tuic: {
    enabled: true,
    congestionControl: 'bbr',
    udpRelayMode: 'native',
    zeroRttHandshake: true,
    heartbeatSec: 15,
    alpn: 'h3',
  },
  fortress: {
    mtu: 1200,
    fragmentChunkBytes: 24,
    redundantLanes: 3,
    keepaliveSec: 8,
    retryBudget: 5,
    maxLossPercent: 20,
    strictHttp11: true,
    dnsFallbackFirst: true,
    autoSwitchOnLoss: true,
  },
};

export const DEFAULT_ROUTING: RoutingConfig = {
  mode: 'bypass-local',
  bypassDomains: [
    '*.ir',
    '*.shaparak.ir',
    '*.digikala.com',
    '*.snapp.ir',
    '*.aparat.com',
    '*.divar.ir',
  ],
  bypassCidrs: [
    '10.0.0.0/8',
    '172.16.0.0/12',
    '192.168.0.0/16',
    '127.0.0.0/8',
  ],
  bypassApps: [
    'ir.nasim',
    'cab.snapp.passenger',
  ],
  dohProvider: 'cloudflare',
  customDnsProtocol: 'doh',
  customDohUrl: '',
  antiLeakDns: true,
  ipv6Mode: 'prefer-v4',
};

export const STORAGE_KEYS = {
  selectedServerId: 'aamoza_v3_server_id',
  selectedCdnHost: 'aamoza_v3_cdn_host',
  selectedPort: 'aamoza_v3_port',
  selectedProtocol: 'aamoza_v3_protocol',
  selectedPorts: 'aamoza_v3_scan_ports',
  customCdns: 'aamoza_v3_custom_cdns',
  favoriteServers: 'aamoza_v3_favorites',
  serverResults: 'aamoza_v3_server_pings',
  cdnResults: 'aamoza_v3_cdn_pings',
  stack: 'aamoza_v3_stack',
  routing: 'aamoza_v3_routing',
  savedCombos: 'aamoza_v3_combos',
  lang: 'aamoza_v3_lang',
  theme: 'aamoza_v3_theme',
  latencyHistory: 'aamoza_v3_latency_history',
  speedTest: 'aamoza_v3_speedtest',
  soundEnabled: 'aamoza_v3_sound',
  connectionErrors: 'aamoza_v3_conn_errors',
  uiPrefs: 'aamoza_v3_ui_prefs',
  keepAlive: 'aamoza_v3_keep_alive',
  profiles: 'aamoza_v4_profiles',
  selectedProfileId: 'aamoza_v4_profile_id',
};

export const DEFAULT_UI_PREFS: UiPreferences = {
  neonAccent: true,
  glassBlur: true,
  compactDensity: false,
};

export const DEFAULT_KEEP_ALIVE: KeepAliveConfig = {
  enabled: true,
  intervalSec: 5,
  backoffStrategy: 'exponential',
  maxRetries: 5,
  baseDelaySec: 2,
};
