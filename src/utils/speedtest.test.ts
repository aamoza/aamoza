import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appendLatencyPoint,
  clampBandwidthMbps,
  clampIntervalSec,
  computeLatencyStats,
  computeMbps,
  computePacketLossPercent,
} from './speedtest.ts';

test('computeMbps accurately converts bytes and durationMs to Mbps', () => {
  // 1,000,000 bytes in 1,000 ms = 8 Mbps
  assert.equal(computeMbps(1_000_000, 1000), 8);
  // 2,000,000 bytes in 200 ms = 80 Mbps
  assert.equal(computeMbps(2_000_000, 200), 80);
  // 0 or invalid inputs safely return 0
  assert.equal(computeMbps(0, 500), 0);
  assert.equal(computeMbps(1024, 0), 0);
  assert.equal(computeMbps(-100, 200), 0);
});

test('computeLatencyStats calculates avg, min, max, and mean absolute jitter', () => {
  assert.deepEqual(computeLatencyStats([]), { avgMs: 0, minMs: 0, maxMs: 0, jitterMs: 0 });
  assert.deepEqual(computeLatencyStats([42]), { avgMs: 42, minMs: 42, maxMs: 42, jitterMs: 0 });
  // samples: 20, 30, 25, 45 => avg=30, min=20, max=45, diffs=10,5,20 => jitter=12
  assert.deepEqual(computeLatencyStats([20, 30, 25, 45]), {
    avgMs: 30,
    minMs: 20,
    maxMs: 45,
    jitterMs: 12,
  });
});

test('computePacketLossPercent counts failed or null RTT samples accurately', () => {
  assert.equal(computePacketLossPercent([]), 0);
  assert.equal(
    computePacketLossPercent([
      { id: '1', time: '00:00:01', rttMs: 30, source: 'monitor' },
      { id: '2', time: '00:00:02', rttMs: null, failed: true, source: 'monitor' },
      { id: '3', time: '00:00:03', rttMs: 42, source: 'monitor' },
      { id: '4', time: '00:00:04', rttMs: 25, source: 'monitor' },
    ]),
    25
  );
});

test('appendLatencyPoint caps ring buffer at maxPoints and ignores invalid samples', () => {
  const start = Array.from({ length: 4 }, (_, i) => ({
    id: `p-${i}`,
    time: `00:00:0${i}`,
    rttMs: 20 + i,
    source: 'monitor' as const,
  }));
  const grown = appendLatencyPoint(start, { id: 'p-4', time: '00:00:04', rttMs: 50, source: 'probe' }, 4);
  assert.equal(grown.length, 4);
  assert.equal(grown[0].id, 'p-1');
  assert.equal(grown[3].id, 'p-4');

  const unchanged = appendLatencyPoint(grown, { id: 'bad', time: '00:00:05', rttMs: -1, source: 'probe' }, 4);
  assert.equal(unchanged.length, 4);
  assert.equal(unchanged[3].id, 'p-4');

  const withFailure = appendLatencyPoint(unchanged, { id: 'fail', time: '00:00:06', rttMs: null, failed: true, source: 'monitor' }, 4);
  assert.equal(withFailure.length, 4);
  assert.equal(withFailure[3].failed, true);
});

test('clamp helpers bound bandwidth and interval inputs', () => {
  assert.equal(clampBandwidthMbps(0, 50), 1);
  assert.equal(clampBandwidthMbps(5000, 50), 2000);
  assert.equal(clampBandwidthMbps(125.4, 50), 125);
  assert.equal(clampIntervalSec(2, 10, 120, 30), 10);
  assert.equal(clampIntervalSec(240, 10, 120, 30), 120);
  assert.equal(clampIntervalSec(45.6, 10, 120, 30), 46);
});
