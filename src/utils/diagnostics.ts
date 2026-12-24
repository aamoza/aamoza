import { computeLatencyStats, computePacketLossPercent } from './speedtest';
import type {
  AamozaProtocolId,
  ConnectionErrorEntry,
  ConnectionStatus,
  HybridStackConfig,
  LatencyPoint,
  ProbeResult,
  RoutingConfig,
  ServerNode,
  SpeedTestResult,
  ThroughputPoint,
} from './types';

export const HEALTH_WARN_LATENCY_MS = 300;
export const HEALTH_WARN_LOSS_PERCENT = 25;
export const MAX_CONNECTION_ERRORS = 50;

export interface ConnectionHealthAssessment {
  degraded: boolean;
  highLatency: boolean;
  highPacketLoss: boolean;
  latestRttMs: number | null;
  lossPercent: number;
}

export function assessConnectionHealth(params: {
  isConnected: boolean;
  latestRttMs: number | null;
  lossPercent: number;
}): ConnectionHealthAssessment {
  const { isConnected, latestRttMs, lossPercent } = params;
  const safeLoss = Number.isFinite(lossPercent) ? Math.max(0, Math.min(100, lossPercent)) : 0;
  const safeRtt =
    latestRttMs != null && Number.isFinite(latestRttMs) && latestRttMs >= 0
      ? Math.round(latestRttMs)
      : null;

  if (!isConnected) {
    return {
      degraded: false,
      highLatency: false,
      highPacketLoss: false,
      latestRttMs: safeRtt,
      lossPercent: safeLoss,
    };
  }

  const highLatency = safeRtt != null && safeRtt > HEALTH_WARN_LATENCY_MS;
  const highPacketLoss = safeLoss > HEALTH_WARN_LOSS_PERCENT;

  return {
    degraded: highLatency || highPacketLoss,
    highLatency,
    highPacketLoss,
    latestRttMs: safeRtt,
    lossPercent: safeLoss,
  };
}

export function appendConnectionError(
  list: ConnectionErrorEntry[],
  entry: ConnectionErrorEntry,
  maxEntries = MAX_CONNECTION_ERRORS
): ConnectionErrorEntry[] {
  const limit = Math.max(1, Math.floor(maxEntries));
  return [entry, ...list].slice(0, limit);
}

export interface DiagnosticReportParams {
  status: ConnectionStatus;
  selectedProtocol: AamozaProtocolId;
  selectedServer: ServerNode;
  selectedCdnHost: string;
  selectedPort: number;
  activePing: ProbeResult | null;
  latencyHistory: LatencyPoint[];
  throughputHistory: ThroughputPoint[];
  connectionErrors: ConnectionErrorEntry[];
  lastSpeedTest: SpeedTestResult | null;
  routing: RoutingConfig;
  stack: HybridStackConfig;
  generatedAt?: string;
}

export function buildDiagnosticReport(params: DiagnosticReportParams) {
  const validSamples = params.latencyHistory
    .filter((p) => !p.failed && p.rttMs != null)
    .map((p) => p.rttMs as number);
  const stats = computeLatencyStats(validSamples);
  const packetLossPercent = computePacketLossPercent(params.latencyHistory);
  const latestThroughput =
    params.throughputHistory.length > 0
      ? params.throughputHistory[params.throughputHistory.length - 1]
      : null;
  const peakRxBytesPerSec = params.throughputHistory.reduce(
    (max, p) => Math.max(max, p.rxBytesPerSec),
    0
  );
  const peakTxBytesPerSec = params.throughputHistory.reduce(
    (max, p) => Math.max(max, p.txBytesPerSec),
    0
  );

  return {
    app: 'Aamoza VPN',
    reportType: 'diagnostic-debug-report',
    schemaVersion: 1,
    generatedAt: params.generatedAt ?? new Date().toISOString(),
    session: {
      status: params.status,
      protocol: params.selectedProtocol,
      server: {
        id: params.selectedServer.id,
        country: params.selectedServer.countryEn,
        city: params.selectedServer.cityEn,
        host: params.selectedServer.host,
        port: params.selectedServer.port,
      },
      activeCdnHost: params.selectedCdnHost,
      activePort: params.selectedPort,
      activePing: params.activePing
        ? {
            status: params.activePing.status,
            rttMs: params.activePing.rttMs,
            httpCode: params.activePing.httpCode,
            alpn: params.activePing.alpn,
            checkedAt: params.activePing.checkedAt,
            error: params.activePing.error,
          }
        : null,
    },
    summary: {
      sampleCount: params.latencyHistory.length,
      avgMs: stats.avgMs,
      minMs: stats.minMs,
      maxMs: stats.maxMs,
      jitterMs: stats.jitterMs,
      packetLossPercent,
      errorCount: params.connectionErrors.length,
      lastSpeedTest: params.lastSpeedTest,
    },
    settings: {
      dohProvider: params.routing.dohProvider,
      customDnsProtocol: params.routing.customDnsProtocol,
      customDohUrl: params.routing.customDohUrl,
      antiLeakDns: params.routing.antiLeakDns,
      ipv6Mode: params.routing.ipv6Mode,
      routingMode: params.routing.mode,
      tlsFingerprint: params.stack.tlsFingerprint,
      mtu: params.stack.mtu,
      fortress: params.stack.fortress,
      hysteria2: params.stack.hysteria2,
      tuic: params.stack.tuic,
    },
    throughputSummary: {
      sampleCount: params.throughputHistory.length,
      latestRxBytesPerSec: latestThroughput?.rxBytesPerSec ?? 0,
      latestTxBytesPerSec: latestThroughput?.txBytesPerSec ?? 0,
      peakRxBytesPerSec,
      peakTxBytesPerSec,
    },
    latencyHistory: params.latencyHistory,
    connectionErrors: params.connectionErrors,
  };
}
