import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appendThroughputPoint,
  computeBytesPerSec,
  formatBytesPerSec,
  formatCustomDnsUrl,
  isValidCustomDnsEndpoint,
} from './throughput.ts';

test('computeBytesPerSec and formatBytesPerSec format B/s, KB/s, and MB/s accurately', () => {
  assert.equal(computeBytesPerSec(2048, 500), 4096);
  assert.equal(computeBytesPerSec(0, 500), 0);
  assert.equal(computeBytesPerSec(1024, 0), 0);

  assert.equal(formatBytesPerSec(0), '0 B/s');
  assert.equal(formatBytesPerSec(512), '512 B/s');
  assert.equal(formatBytesPerSec(2048), '2.0 KB/s');
  assert.equal(formatBytesPerSec(2 * 1024 * 1024), '2.00 MB/s');
});

test('appendThroughputPoint bounds buffer length and rejects negative samples', () => {
  const base = Array.from({ length: 3 }, (_, i) => ({
    id: `t-${i}`,
    time: `00:00:0${i}`,
    rxBytesPerSec: 1000 + i,
    txBytesPerSec: 500 + i,
  }));
  const next = appendThroughputPoint(base, { id: 't-3', time: '00:00:03', rxBytesPerSec: 2000, txBytesPerSec: 900 }, 3);
  assert.equal(next.length, 3);
  assert.equal(next[0].id, 't-1');
  assert.equal(next[2].id, 't-3');

  const unchanged = appendThroughputPoint(next, { id: 'bad', time: '00:00:04', rxBytesPerSec: -5, txBytesPerSec: 10 }, 3);
  assert.equal(unchanged.length, 3);
});

test('custom DoH and DoT DNS endpoint validator and formatter', () => {
  assert.equal(isValidCustomDnsEndpoint('https://dns.quad9.net/dns-query', 'doh'), true);
  assert.equal(isValidCustomDnsEndpoint('http://dns.example.com/dns-query', 'doh'), false);
  assert.equal(isValidCustomDnsEndpoint('not-a-url', 'doh'), false);

  assert.equal(isValidCustomDnsEndpoint('tls://dns.quad9.net:853', 'dot'), true);
  assert.equal(isValidCustomDnsEndpoint('dns.adguard-dns.com', 'dot'), true);
  assert.equal(isValidCustomDnsEndpoint('dns.example.com:99999', 'dot'), false);
  assert.equal(isValidCustomDnsEndpoint('invalid', 'dot'), false);

  assert.equal(formatCustomDnsUrl('dns.quad9.net', 'dot'), 'tls://dns.quad9.net:853');
  assert.equal(formatCustomDnsUrl('tls://1.1.1.1:853', 'dot'), 'tls://1.1.1.1:853');
  assert.equal(formatCustomDnsUrl('https://1.1.1.1/dns-query', 'doh'), 'https://1.1.1.1/dns-query');
});
