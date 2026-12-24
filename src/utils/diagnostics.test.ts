import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendConnectionError,
  assessConnectionHealth,
  buildDiagnosticReport,
  HEALTH_WARN_LATENCY_MS,
  HEALTH_WARN_LOSS_PERCENT,
} from './diagnostics.ts';
import { DEFAULT_HYBRID_STACK, DEFAULT_ROUTING } from './presets.ts';
import { COUNTRY_SERVERS } from './servers.ts';
import type { ConnectionErrorEntry } from './types.ts';

test('assessConnectionHealth flags active sessions above 300ms latency or 25% loss only', () => {
  const disconnected = assessConnectionHealth({
    isConnected: false,
    latestRttMs: 900,
    lossPercent: 80,
  });
  assert.equal(disconnected.degraded, false);

  const healthyBoundary = assessConnectionHealth({
    isConnected: true,
    latestRttMs: HEALTH_WARN_LATENCY_MS,
    lossPercent: HEALTH_WARN_LOSS_PERCENT,
  });
  assert.equal(healthyBoundary.degraded, false);
  assert.equal(healthyBoundary.highLatency, false);
  assert.equal(healthyBoundary.highPacketLoss, false);

  const highLat = assessConnectionHealth({
    isConnected: true,
    latestRttMs: HEALTH_WARN_LATENCY_MS + 1,
    lossPercent: 0,
  });
  assert.equal(highLat.degraded, true);
  assert.equal(highLat.highLatency, true);
  assert.equal(highLat.highPacketLoss, false);

  const highLoss = assessConnectionHealth({
    isConnected: true,
    latestRttMs: 42,
    lossPercent: HEALTH_WARN_LOSS_PERCENT + 1,
  });
  assert.equal(highLoss.degraded, true);
  assert.equal(highLoss.highLatency, false);
  assert.equal(highLoss.highPacketLoss, true);
});

test('appendConnectionError prepends newest errors and enforces max length', () => {
  let list: ConnectionErrorEntry[] = [];
  for (let i = 0; i < 5; i += 1) {
    list = appendConnectionError(
      list,
      {
        id: `err-${i}`,
        timestamp: `2026-12-24T00:00:0${i}Z`,
        source: 'monitor',
        protocol: 'cascade',
        host: 'www.fastly.com',
        port: 443,
        status: 'timeout',
        message: `timeout ${i}`,
      },
      3
    );
  }
  assert.equal(list.length, 3);
  assert.equal(list[0].id, 'err-4');
  assert.equal(list[2].id, 'err-2');
});

test('buildDiagnosticReport compiles latency stats, packet loss, throughput, and errors', () => {
  const report = buildDiagnosticReport({
    status: 'connected',
    selectedProtocol: 'fortress',
    selectedServer: COUNTRY_SERVERS[0],
    selectedCdnHost: 'www.fastly.com',
    selectedPort: 443,
    activePing: {
      id: 'p1',
      label: 'www.fastly.com',
      host: 'www.fastly.com',
      resolvedIp: '151.101.1.57',
      port: 443,
      method: 'https',
      status: 'healthy',
      httpCode: 200,
      alpn: 'http/1.1',
      tlsMs: 12,
      tcpMs: 8,
      rttMs: 40,
      serverHeader: 'Fastly',
      error: null,
      checkedAt: '2026-12-24T01:00:00Z',
      challengeDetected: false,
    },
    latencyHistory: [
      { id: '1', time: '01:00:00', rttMs: 20, source: 'monitor' },
      { id: '2', time: '01:00:03', rttMs: null, failed: true, source: 'monitor' },
      { id: '3', time: '01:00:06', rttMs: 40, source: 'monitor' },
    ],
    throughputHistory: [
      { id: 't1', time: '01:00:00', rxBytesPerSec: 1024, txBytesPerSec: 2048 },
      { id: 't2', time: '01:00:02', rxBytesPerSec: 4096, txBytesPerSec: 1024 },
    ],
    connectionErrors: [
      {
        id: 'e1',
        timestamp: '2026-12-24T01:00:03Z',
        source: 'monitor',
        protocol: 'fortress',
        host: 'www.fastly.com',
        port: 443,
        status: 'timeout',
        message: 'Probe timeout',
      },
    ],
    lastSpeedTest: null,
    routing: DEFAULT_ROUTING,
    stack: DEFAULT_HYBRID_STACK,
    generatedAt: '2026-12-24T01:00:10Z',
  });

  assert.equal(report.app, 'Aamoza VPN');
  assert.equal(report.reportType, 'diagnostic-debug-report');
  assert.equal(report.summary.sampleCount, 3);
  assert.equal(report.summary.avgMs, 30);
  assert.equal(report.summary.packetLossPercent, 33);
  assert.equal(report.summary.errorCount, 1);
  assert.equal(report.throughputSummary.peakRxBytesPerSec, 4096);
  assert.equal(report.throughputSummary.latestTxBytesPerSec, 1024);
  assert.equal(report.connectionErrors[0].status, 'timeout');
});
