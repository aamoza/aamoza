import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildQuadraticRoutePath,
  computeRegionalLatencyStats,
  projectLonLat,
  SERVER_COORDS,
} from './geo.ts';
import {
  computeReconnectDelayMs,
  formatBackoffSchedule,
  resolveKeepAliveIntervalMs,
} from './keepAlive.ts';
import { COUNTRY_SERVERS } from './servers.ts';
import type { ProbeResult } from './types.ts';

test('projectLonLat maps all server coordinates cleanly inside map viewport bounds', () => {
  for (const server of COUNTRY_SERVERS) {
    const coord = SERVER_COORDS[server.id];
    assert.ok(coord, `Missing coordinate for ${server.id}`);
    const pt = projectLonLat(coord.lon, coord.lat, 1000, 480);
    assert.ok(pt.x >= 0 && pt.x <= 1000, `x out of range for ${server.id}: ${pt.x}`);
    assert.ok(pt.y >= 0 && pt.y <= 480, `y out of range for ${server.id}: ${pt.y}`);
  }
});

test('buildQuadraticRoutePath produces a valid curved SVG quadratic path', () => {
  const path = buildQuadraticRoutePath({ x: 640, y: 160 }, { x: 520, y: 110 });
  assert.match(path, /^M 640 160 Q [\d.]+ [\d.]+ 520 110$/);
});

test('computeRegionalLatencyStats calculates averages per region from real probe results', () => {
  const results: Record<string, ProbeResult> = {
    'de-fra': {
      id: 'de-fra',
      label: 'Germany',
      host: 'www.fastly.com',
      resolvedIp: '151.101.1.57',
      port: 443,
      method: 'https',
      status: 'healthy',
      httpCode: 200,
      alpn: 'http/1.1',
      tlsMs: 10,
      tcpMs: 8,
      rttMs: 40,
      serverHeader: 'Fastly',
      error: null,
      checkedAt: '2026-12-24T00:00:00Z',
      challengeDetected: false,
    },
    'nl-ams': {
      id: 'nl-ams',
      label: 'Netherlands',
      host: 'cloudflare.com',
      resolvedIp: '104.16.132.229',
      port: 443,
      method: 'https',
      status: 'healthy',
      httpCode: 200,
      alpn: 'http/1.1',
      tlsMs: 12,
      tcpMs: 9,
      rttMs: 60,
      serverHeader: 'cloudflare',
      error: null,
      checkedAt: '2026-12-24T00:00:00Z',
      challengeDetected: false,
    },
  };
  const stats = computeRegionalLatencyStats(COUNTRY_SERVERS, results);
  const europe = stats.find((s) => s.region === 'europe');
  assert.ok(europe);
  assert.equal(europe.tested, 2);
  assert.equal(europe.healthy, 2);
  assert.equal(europe.avgMs, 50);
  assert.equal(europe.minMs, 40);
});

test('computeReconnectDelayMs implements fixed, linear, and exponential backoff with capping', () => {
  assert.equal(computeReconnectDelayMs('fixed', 3, 2), 2000);
  assert.equal(computeReconnectDelayMs('linear', 3, 2), 6000);
  assert.equal(computeReconnectDelayMs('exponential', 1, 2), 2000);
  assert.equal(computeReconnectDelayMs('exponential', 3, 2), 8000);
  assert.equal(computeReconnectDelayMs('exponential', 10, 2, 30), 30000);
  assert.deepEqual(formatBackoffSchedule('exponential', 2, 4), ['2s', '4s', '8s', '16s']);
});

test('resolveKeepAliveIntervalMs clamps bounds and accelerates in Fortress mode', () => {
  assert.equal(
    resolveKeepAliveIntervalMs(
      { enabled: true, intervalSec: 10, backoffStrategy: 'exponential', maxRetries: 5, baseDelaySec: 2 },
      false
    ),
    10000
  );
  assert.equal(
    resolveKeepAliveIntervalMs(
      { enabled: true, intervalSec: 10, backoffStrategy: 'exponential', maxRetries: 5, baseDelaySec: 2 },
      true
    ),
    3000
  );
  assert.equal(
    resolveKeepAliveIntervalMs(
      { enabled: true, intervalSec: 1, backoffStrategy: 'fixed', maxRetries: 3, baseDelaySec: 1 },
      false
    ),
    3000
  );
});
