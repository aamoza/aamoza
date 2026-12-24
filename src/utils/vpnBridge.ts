import { Capacitor, registerPlugin } from '@capacitor/core';
import type { ProbeResult, VpnEngineStatus } from './types';

/* ------------------------------------------------------------------ */
/* Native plugin contract                                              */
/* ------------------------------------------------------------------ */

export interface NativePingTarget {
  id: string;
  label: string;
  host: string;
  port: number;
  sni?: string;
  tls?: boolean;
}

interface NativeProbe {
  id: string;
  label: string;
  host: string;
  resolvedIp: string | null;
  port: number;
  method: string;
  status: ProbeResult['status'];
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

export interface AamozaVpnPluginInterface {
  connect(options: {
    config: string;
    profileName: string;
    mtu: number;
    socksPort: number;
    restartBudget?: number;
    bypassApps?: string[];
  }): Promise<{ ok: boolean; state: string }>;
  disconnect(): Promise<{ ok: boolean }>;
  status(): Promise<VpnEngineStatus>;
  pingHosts(options: {
    targets: NativePingTarget[];
    timeoutMs?: number;
    concurrency?: number;
  }): Promise<{ results: NativeProbe[] }>;
  speedTest(options: {
    downloadBytes: number;
    uploadBytes: number;
  }): Promise<{
    downloadMbps: number | null;
    uploadMbps: number | null;
    bytesDownloaded: number;
    bytesUploaded: number;
  }>;
  fetchSubscription(options: { url: string }): Promise<{ content: string }>;
  ensureNotificationPermission(): Promise<{ granted: boolean }>;
}

export const AamozaVpn = registerPlugin<AamozaVpnPluginInterface>('AamozaVpn');

export const isNativePlatform = Capacitor.isNativePlatform();

/* ------------------------------------------------------------------ */
/* Probe helpers (native-first, dev-server fallback)                   */
/* ------------------------------------------------------------------ */

export function mapNativeProbe(n: NativeProbe): ProbeResult {
  return {
    id: n.id,
    label: n.label,
    host: n.host,
    resolvedIp: n.resolvedIp ?? null,
    port: n.port,
    method: (n.method === 'tls' ? 'tls' : n.method === 'https' ? 'https' : 'tcp') as ProbeResult['method'],
    status: n.status,
    httpCode: n.httpCode ?? null,
    alpn: n.alpn ?? null,
    tlsMs: n.tlsMs ?? null,
    tcpMs: n.tcpMs ?? null,
    rttMs: n.rttMs ?? null,
    serverHeader: n.serverHeader ?? null,
    error: n.error ?? null,
    checkedAt: n.checkedAt ?? new Date().toISOString(),
    challengeDetected: Boolean(n.challengeDetected),
  };
}

export function targetSupportsTls(port: number): boolean {
  return port !== 80 && port !== 8080;
}

export async function pingViaBridge(
  target: NativePingTarget,
  timeoutMs = 5000
): Promise<ProbeResult | null> {
  if (!isNativePlatform) return null;
  const res = await AamozaVpn.pingHosts({
    targets: [target],
    timeoutMs,
    concurrency: 1,
  });
  const first = res.results?.[0];
  return first ? mapNativeProbe(first) : null;
}

export async function scanViaBridge(
  targets: NativePingTarget[],
  timeoutMs = 6000,
  concurrency = 8
): Promise<ProbeResult[] | null> {
  if (!isNativePlatform || targets.length === 0) return null;
  const res = await AamozaVpn.pingHosts({ targets, timeoutMs, concurrency });
  return (res.results ?? []).map(mapNativeProbe);
}

export async function fetchEngineStatus(): Promise<VpnEngineStatus | null> {
  if (!isNativePlatform) return null;
  return AamozaVpn.status();
}
