import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAamozaUri,
  clampMtu,
  clampPort,
  classifyHttpStatus,
  isPrivateOrReservedIpv4,
  isPrivateOrReservedIpv6,
  isValidCidr,
  isValidDomainName,
  isValidPublicHostInput,
  parseAamozaUri,
  rankProbeResults,
  selectBestEndpoint,
} from './network';
import { buildCdnPortMatrix, BUILTIN_CDN_POOL, parseBulkCdnList } from './cdnPool';
import type { ProbeResult } from './types';

test('SSRF guards block private, loopback, and metadata IPv4/IPv6 addresses', () => {
  assert.equal(isPrivateOrReservedIpv4('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIpv4('10.0.0.1'), true);
  assert.equal(isPrivateOrReservedIpv4('192.168.1.1'), true);
  assert.equal(isPrivateOrReservedIpv4('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIpv4('151.101.1.140'), false);
  assert.equal(isPrivateOrReservedIpv6('::1'), true);
  assert.equal(isPrivateOrReservedIpv6('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIpv6('2606:4700:4700::1111'), false);
});

test('validators check public hosts, domains, CIDRs, ports, and MTU', () => {
  assert.equal(isValidPublicHostInput('localhost'), false);
  assert.equal(isValidPublicHostInput('192.168.0.1'), false);
  assert.equal(isValidPublicHostInput('104.18.32.7'), true);
  assert.equal(isValidDomainName('www.fastly.com'), true);
  assert.equal(isValidCidr('10.0.0.0/8'), true);
  assert.equal(isValidCidr('10.0.0.0/99'), false);
  assert.equal(clampPort(8443), 8443);
  assert.equal(clampPort(99999, 443), 443);
  assert.equal(clampMtu(1100), 1200);
  assert.equal(clampMtu(1650), 1500);
});

test('status classification and ranking work accurately', () => {
  assert.deepEqual(classifyHttpStatus(200), { status: 'healthy', challengeDetected: false });
  assert.deepEqual(classifyHttpStatus(406), { status: 'challenge', challengeDetected: true });

  const sample: ProbeResult[] = [
    {
      id: 'a', label: 'Slow', host: 'a.example.com', resolvedIp: '1.1.1.1', port: 443,
      method: 'https', status: 'healthy', httpCode: 200, alpn: 'http/1.1', tlsMs: null, tcpMs: null,
      rttMs: 220, serverHeader: null, error: null, checkedAt: '', challengeDetected: false,
    },
    {
      id: 'b', label: 'Fast', host: 'b.example.com', resolvedIp: '151.101.1.57', port: 443,
      method: 'https', status: 'healthy', httpCode: 200, alpn: 'http/1.1', tlsMs: null, tcpMs: null,
      rttMs: 29, serverHeader: null, error: null, checkedAt: '', challengeDetected: false,
    },
  ];
  assert.equal(rankProbeResults(sample)[0].id, 'b');
  assert.equal(selectBestEndpoint(sample)?.id, 'b');
});

test('aamoza:// URI encode and decode round-trip', () => {
  const uri = buildAamozaUri({
    name: 'Germany Fast',
    host: '104.18.32.7',
    port: 2053,
    sni: 'www.fastly.com',
    protocol: 'cascade',
    mtu: 1280,
    fragment: true,
    anti406: true,
  });
  assert.match(uri, /^aamoza:\/\//);
  const parsed = parseAamozaUri(uri);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.host, '104.18.32.7');
  assert.equal(parsed.port, 2053);
  assert.equal(parsed.protocol, 'cascade');
  assert.equal(parsed.sni, 'www.fastly.com');
  assert.equal(parsed.mtu, 1280);
});

test('CDN pool matrix builder and bulk parser filter invalid and private entries', () => {
  assert.ok(BUILTIN_CDN_POOL.length >= 25);
  const matrix = buildCdnPortMatrix(BUILTIN_CDN_POOL.slice(0, 3), [443, 8443]);
  assert.equal(matrix.length, 6);
  assert.equal(matrix[0].port, 443);
  assert.equal(matrix[1].port, 8443);

  const bulk = parseBulkCdnList('1.1.1.1\n192.168.1.1\nlocalhost\n104.18.32.7:2053\n1.1.1.1');
  assert.equal(bulk.length, 2);
  assert.equal(bulk[0].host, '1.1.1.1');
  assert.equal(bulk[1].defaultPort, 2053);
});
