export type Language = 'fa' | 'en';
export type ThemeMode = 'dark' | 'light';
export type NavTab = 'connect' | 'servers' | 'cdn' | 'compose' | 'settings';

export type AamozaProtocolId =
  | 'edge'
  | 'front'
  | 'dns'
  | 'cascade'
  | 'fortress';

export type ServerRegion = 'all' | 'europe' | 'americas' | 'asia' | 'middle-east';
export type CdnProvider = 'Cloudflare' | 'Fastly' | 'Gcore' | 'Bunny' | 'CloudFront' | 'Akamai' | 'Google' | 'Quad9' | 'Custom';
export type ProbeMethod = 'https' | 'tls' | 'tcp';
export type DohProviderKey = 'cloudflare' | 'google' | 'quad9' | 'custom';
export type CustomDnsProtocol = 'doh' | 'dot';
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';
export type TransportOrderOption = 'h2' | 'h1.1' | 'h3';

export interface ServerNode {
  id: string;
  countryCode: string;
  flag: string;
  countryFa: string;
  countryEn: string;
  cityFa: string;
  cityEn: string;
  region: Exclude<ServerRegion, 'all'>;
  host: string;
  port: number;
  protocols: AamozaProtocolId[];
  recommendedCdnId?: string;
}

export interface CdnEndpoint {
  id: string;
  label: string;
  host: string;
  provider: CdnProvider;
  defaultPort: number;
  supportsTls: boolean;
  custom?: boolean;
}

export interface CombinedEndpoint {
  id: string;
  serverId: string;
  cdnId: string;
  host: string;
  sni: string;
  port: number;
  protocol: AamozaProtocolId;
}

export type ProbeStatus = 'healthy' | 'challenge' | 'blocked' | 'timeout' | 'error';

export interface ProbeResult {
  id: string;
  label: string;
  host: string;
  resolvedIp: string | null;
  port: number;
  method: ProbeMethod;
  status: ProbeStatus;
  httpCode: number | null;
  alpn: string | null;
  tlsMs: number | null;
  tcpMs: number | null;
  rttMs: number | null;
  serverHeader: string | null;
  error: string | null;
  checkedAt: string;
  challengeDetected: boolean;
}

export interface DohAnswer {
  name: string;
  type: number;
  TTL: number;
  data: string;
}

export interface DohResponse {
  provider: DohProviderKey;
  domain: string;
  recordType: string;
  status: number;
  rttMs: number;
  answers: DohAnswer[];
  error?: string;
}

export type HysteriaCongestionControl = 'bbr' | 'cubic' | 'brutal';
export type TuicCongestionControl = 'bbr' | 'cubic' | 'new_reno';

export interface Hysteria2Config {
  enabled: boolean;
  congestionControl: HysteriaCongestionControl;
  upMbps: number;
  downMbps: number;
  obfsType: 'none' | 'salamander';
  hopIntervalSec: number;
}

export interface TuicConfig {
  enabled: boolean;
  congestionControl: TuicCongestionControl;
  udpRelayMode: 'native' | 'quic';
  zeroRttHandshake: boolean;
  heartbeatSec: number;
  alpn: 'h3' | 'h3,h2';
}

export interface FortressConfig {
  mtu: number;
  fragmentChunkBytes: number;
  redundantLanes: number;
  keepaliveSec: number;
  retryBudget: number;
  maxLossPercent: number;
  strictHttp11: boolean;
  dnsFallbackFirst: boolean;
  autoSwitchOnLoss: boolean;
}

export interface HybridStackConfig {
  edgeEnabled: boolean;
  frontEnabled: boolean;
  dnsTunnelEnabled: boolean;
  fragmentEnabled: boolean;
  anti406Enabled: boolean;
  multipathDns: boolean;
  silentRefresh: boolean;
  autoFailover: boolean;
  upstreamProxy: string;
  customSni: string;
  mtu: number;
  protocolOrder: TransportOrderOption[];
  tlsFingerprint: 'browser-a' | 'browser-b' | 'browser-c' | 'random';
  hysteria2: Hysteria2Config;
  tuic: TuicConfig;
  fortress: FortressConfig;
}

export interface RoutingConfig {
  mode: 'bypass-local' | 'global' | 'whitelist';
  bypassDomains: string[];
  bypassCidrs: string[];
  bypassApps: string[];
  dohProvider: DohProviderKey;
  customDnsProtocol: CustomDnsProtocol;
  customDohUrl: string;
  antiLeakDns: boolean;
  ipv6Mode: 'prefer-v4' | 'auto' | 'dual';
}

export interface SavedCombination {
  id: string;
  name: string;
  serverId: string;
  serverLabel: string;
  cdnHost: string;
  port: number;
  protocol: AamozaProtocolId;
  uri: string;
  rttMs: number | null;
  createdAt: string;
}

export interface LatencyPoint {
  id: string;
  time: string;
  rttMs: number | null;
  failed?: boolean;
  source: 'probe' | 'monitor' | 'speedtest';
}

export type SpeedTestPhase = 'idle' | 'ping' | 'download' | 'upload' | 'done' | 'error';

export interface SpeedTestResult {
  downloadMbps: number | null;
  uploadMbps: number | null;
  latencyMs: number | null;
  jitterMs: number | null;
  testedAt: string;
  bytesDownloaded: number;
  bytesUploaded: number;
}

export interface ThroughputPoint {
  id: string;
  time: string;
  rxBytesPerSec: number;
  txBytesPerSec: number;
}

export interface ConnectionErrorEntry {
  id: string;
  timestamp: string;
  source: 'connect' | 'monitor' | 'ping' | 'failover';
  protocol: AamozaProtocolId;
  host: string;
  port: number;
  status: ProbeStatus | 'network';
  message: string;
}

export interface UiPreferences {
  neonAccent: boolean;
  glassBlur: boolean;
  compactDensity: boolean;
}

export type BackoffStrategy = 'fixed' | 'linear' | 'exponential';

export interface KeepAliveConfig {
  enabled: boolean;
  intervalSec: number;
  backoffStrategy: BackoffStrategy;
  maxRetries: number;
  baseDelaySec: number;
}

/* ------------------------------------------------------------------ */
/* Real server profiles (drive the native Xray engine)                 */
/* ------------------------------------------------------------------ */

export type ProfileProtocol = 'vless' | 'vmess' | 'trojan' | 'shadowsocks';
export type ProfileSecurity = 'none' | 'tls' | 'reality';
export type ProfileTransport = 'tcp' | 'ws' | 'grpc' | 'http' | 'h2';
export type ProfileFingerprint = 'chrome' | 'firefox' | 'safari' | 'random';

export interface ServerProfile {
  id: string;
  name: string;
  protocol: ProfileProtocol;
  address: string;
  port: number;
  uuid?: string;
  password?: string;
  method?: string;
  alterId?: number;
  flow?: string;
  security: ProfileSecurity;
  sni: string;
  transport: ProfileTransport;
  path?: string;
  wsHost?: string;
  serviceName?: string;
  alpn?: string;
  fingerprint?: ProfileFingerprint;
  publicKey?: string;
  shortId?: string;
  spiderX?: string;
  allowInsecure?: boolean;
  createdAt: string;
  lastRttMs?: number | null;
}

export interface VpnEngineStatus {
  state: 'idle' | 'connecting' | 'connected' | 'stopping' | 'error';
  connectedSinceMs: number | null;
  lastError: string | null;
  engineAlive: boolean;
  txBytes: number;
  rxBytes: number;
  profileLabel: string;
}

export interface NativeSpeedTestResult {
  downloadMbps: number | null;
  uploadMbps: number | null;
  bytesDownloaded: number;
  bytesUploaded: number;
}
