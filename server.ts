import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  clampPort,
  classifyHttpStatus,
  isIpv4Literal,
  isIpv6Literal,
  isPrivateOrReservedIpv4,
  isPrivateOrReservedIpv6,
  isValidDomainName,
  isValidPublicHostInput,
} from './src/utils/network.ts';
import type { DohProviderKey, ProbeMethod, ProbeResult } from './src/utils/types.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '128kb' }));

const DOH_URLS: Record<Exclude<DohProviderKey, 'custom'>, string> = {
  cloudflare: 'https://cloudflare-dns.com/dns-query',
  google: 'https://dns.google/resolve',
  quad9: 'https://dns.quad9.net:5053/dns-query',
};

const ALLOWED_DOH_TYPES = new Set(['A', 'AAAA', 'CNAME', 'TXT', 'MX']);
const MAX_SCAN_TARGETS = 16;
const PROBE_TIMEOUT_MS = 4000;

function isIpBlocked(ip: string): boolean {
  if (isIpv4Literal(ip)) return isPrivateOrReservedIpv4(ip);
  if (isIpv6Literal(ip)) return isPrivateOrReservedIpv6(ip);
  return true;
}

async function resolveAndValidateHost(rawHost: string): Promise<{
  host: string;
  resolvedIp: string;
}> {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!isValidPublicHostInput(host)) {
    throw new Error('Hostname or IP is invalid or targets a restricted network range.');
  }

  if (isIpv4Literal(host) || isIpv6Literal(host)) {
    if (isIpBlocked(host)) {
      throw new Error('Restricted or private IP addresses are not permitted.');
    }
    return { host, resolvedIp: host };
  }

  const lookupResults = await dns.lookup(host, { all: true, verbatim: false });
  if (!lookupResults || lookupResults.length === 0) {
    throw new Error('DNS resolution returned no addresses.');
  }
  for (const record of lookupResults) {
    if (isIpBlocked(record.address)) {
      throw new Error('Resolved address falls into a restricted network range.');
    }
  }
  const preferred = lookupResults.find((r) => r.family === 4) ?? lookupResults[0];
  return { host, resolvedIp: preferred.address };
}

function measureTcp(ip: string, port: number, timeoutMs: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const socket = net.createConnection({ host: ip, port });
    socket.setTimeout(timeoutMs);

    const finish = (err?: Error) => {
      socket.removeAllListeners();
      socket.destroy();
      if (err) reject(err);
      else resolve(Math.round(performance.now() - start));
    };

    socket.once('connect', () => finish());
    socket.once('timeout', () => finish(new Error('TCP connection timed out')));
    socket.once('error', (err) => finish(err));
  });
}

function measureTls(
  ip: string,
  host: string,
  port: number,
  timeoutMs: number
): Promise<{ tlsMs: number; alpn: string | null }> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const socket = tls.connect({
      host: ip,
      port,
      servername: isIpv4Literal(host) || isIpv6Literal(host) ? undefined : host,
      ALPNProtocols: ['h2', 'http/1.1'],
      rejectUnauthorized: false,
      timeout: timeoutMs,
    });
    socket.setTimeout(timeoutMs);

    const finish = (err?: Error, alpn: string | null = null) => {
      const elapsed = Math.round(performance.now() - start);
      socket.removeAllListeners();
      socket.destroy();
      if (err) reject(err);
      else resolve({ tlsMs: elapsed, alpn });
    };

    socket.once('secureConnect', () => {
      const proto = typeof socket.alpnProtocol === 'string' ? socket.alpnProtocol : null;
      finish(undefined, proto);
    });
    socket.once('timeout', () => finish(new Error('TLS handshake timed out')));
    socket.once('error', (err) => finish(err));
  });
}

function measureHttpsRequest(
  ip: string,
  host: string,
  port: number,
  reqPath: string,
  timeoutMs: number
): Promise<{
  httpCode: number;
  alpn: string | null;
  serverHeader: string | null;
  rttMs: number;
  tlsMs: number | null;
}> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    let tlsMs: number | null = null;
    const safePath = reqPath.startsWith('/') ? reqPath : `/${reqPath}`;

    const useHttps = port !== 80;
    const mod = useHttps ? https : http;
    const req = mod.request(
      {
        host: ip,
        port,
        path: safePath,
        method: 'HEAD',
        timeout: timeoutMs,
        headers: {
          Host: host,
          'User-Agent': 'AamozaVPN-Prober/2.0',
          Accept: '*/*',
          Connection: 'close',
        },
        ...(useHttps
          ? {
              servername: isIpv4Literal(host) || isIpv6Literal(host) ? undefined : host,
              rejectUnauthorized: false,
              ALPNProtocols: ['http/1.1'],
            }
          : {}),
      },
      (res) => {
        const rttMs = Math.round(performance.now() - start);
        const tlsSocket = res.socket as tls.TLSSocket;
        const alpn =
          useHttps && typeof tlsSocket.alpnProtocol === 'string'
            ? tlsSocket.alpnProtocol
            : null;
        const serverHeader =
          typeof res.headers.server === 'string' ? res.headers.server.slice(0, 64) : null;
        res.resume();
        res.on('end', () => {
          resolve({
            httpCode: res.statusCode ?? 0,
            alpn,
            serverHeader,
            rttMs,
            tlsMs,
          });
        });
      }
    );

    req.on('socket', (sock) => {
      if (useHttps) {
        sock.once('secureConnect', () => {
          tlsMs = Math.round(performance.now() - start);
        });
      }
    });

    req.once('timeout', () => {
      req.destroy(new Error('HTTPS probe timed out'));
    });

    req.once('error', (err) => reject(err));
    req.end();
  });
}

async function runSingleProbe(input: {
  id?: string;
  label?: string;
  host: string;
  port?: number;
  path?: string;
  method?: ProbeMethod;
}): Promise<ProbeResult> {
  const checkedAt = new Date().toISOString();
  const method: ProbeMethod =
    input.method === 'tcp' || input.method === 'tls' ? input.method : 'https';
  const port = clampPort(input.port, 443);
  const label = (input.label || input.host).slice(0, 80);
  const id = (input.id || `${input.host}:${port}`).slice(0, 120);

  let host = input.host.trim();
  let resolvedIp: string | null = null;

  try {
    const validated = await resolveAndValidateHost(host);
    host = validated.host;
    resolvedIp = validated.resolvedIp;

    if (method === 'tcp') {
      const tcpMs = await measureTcp(resolvedIp, port, PROBE_TIMEOUT_MS);
      return {
        id,
        label,
        host,
        resolvedIp,
        port,
        method,
        status: 'healthy',
        httpCode: null,
        alpn: null,
        tlsMs: null,
        tcpMs,
        rttMs: tcpMs,
        serverHeader: null,
        error: null,
        checkedAt,
        challengeDetected: false,
      };
    }

    if (method === 'tls') {
      const tcpMs = await measureTcp(resolvedIp, port, PROBE_TIMEOUT_MS);
      const { tlsMs, alpn } = await measureTls(resolvedIp, host, port, PROBE_TIMEOUT_MS);
      return {
        id,
        label,
        host,
        resolvedIp,
        port,
        method,
        status: 'healthy',
        httpCode: null,
        alpn,
        tlsMs,
        tcpMs,
        rttMs: tlsMs,
        serverHeader: null,
        error: null,
        checkedAt,
        challengeDetected: false,
      };
    }

    const res = await measureHttpsRequest(
      resolvedIp,
      host,
      port,
      input.path || '/',
      PROBE_TIMEOUT_MS
    );
    const { status, challengeDetected } = classifyHttpStatus(res.httpCode);
    return {
      id,
      label,
      host,
      resolvedIp,
      port,
      method,
      status,
      httpCode: res.httpCode,
      alpn: res.alpn,
      tlsMs: res.tlsMs,
      tcpMs: null,
      rttMs: res.rttMs,
      serverHeader: res.serverHeader,
      error: null,
      checkedAt,
      challengeDetected,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Probe failed';
    const isTimeout = message.toLowerCase().includes('timed out');
    const isBlocked =
      message.toLowerCase().includes('econnrefused') ||
      message.toLowerCase().includes('econnreset') ||
      message.toLowerCase().includes('enetunreach') ||
      message.toLowerCase().includes('restricted');

    return {
      id,
      label,
      host,
      resolvedIp,
      port,
      method,
      status: isTimeout ? 'timeout' : isBlocked ? 'blocked' : 'error',
      httpCode: null,
      alpn: null,
      tlsMs: null,
      tcpMs: null,
      rttMs: null,
      serverHeader: null,
      error: message,
      checkedAt,
      challengeDetected: false,
    };
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'Aamoza VPN', time: new Date().toISOString() });
});

// Pre-generated incompressible random chunk reused across speed test streams
const SPEEDTEST_CHUNK_BYTES = 64 * 1024;
const SPEEDTEST_MAX_BYTES = 4 * 1024 * 1024;
const SPEEDTEST_MIN_BYTES = 64 * 1024;
const SPEEDTEST_DEFAULT_BYTES = 2 * 1024 * 1024;
const SPEEDTEST_CHUNK = crypto.randomBytes(SPEEDTEST_CHUNK_BYTES);

app.get('/api/speedtest/ping', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({ t: Date.now() });
});

app.get('/api/speedtest/download', (req, res) => {
  const rawBytes = Number(req.query.bytes);
  const totalBytes = Number.isFinite(rawBytes)
    ? Math.max(SPEEDTEST_MIN_BYTES, Math.min(SPEEDTEST_MAX_BYTES, Math.floor(rawBytes)))
    : SPEEDTEST_DEFAULT_BYTES;

  res.status(200);
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Length', String(totalBytes));
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Content-Encoding', 'identity');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  let remaining = totalBytes;
  let closed = false;
  res.once('close', () => {
    closed = true;
  });

  const pushNext = () => {
    while (remaining > 0 && !closed) {
      const size = Math.min(remaining, SPEEDTEST_CHUNK_BYTES);
      const buf = size === SPEEDTEST_CHUNK_BYTES ? SPEEDTEST_CHUNK : SPEEDTEST_CHUNK.subarray(0, size);
      remaining -= size;
      if (!res.write(buf)) {
        res.once('drain', pushNext);
        return;
      }
    }
    if (!closed) res.end();
  };

  pushNext();
});

app.post('/api/speedtest/upload', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const start = performance.now();
  let receivedBytes = 0;
  let aborted = false;

  req.on('data', (chunk: Buffer) => {
    if (aborted) return;
    receivedBytes += chunk.length;
    if (receivedBytes > SPEEDTEST_MAX_BYTES) {
      aborted = true;
      res.status(413).json({ error: 'Upload payload exceeds 4 MB limit.' });
      req.destroy();
    }
  });

  req.once('end', () => {
    if (aborted) return;
    const durationMs = Math.max(1, Math.round(performance.now() - start));
    const mbps = Number(((receivedBytes * 8) / (durationMs / 1000) / 1_000_000).toFixed(2));
    res.json({ receivedBytes, durationMs, mbps });
  });

  req.once('error', () => {
    if (!aborted && !res.headersSent) {
      res.status(500).json({ error: 'Upload stream interrupted.' });
    }
  });
});

// Compact bounded echo endpoint for real-time incoming/outgoing B/s monitoring
const ECHO_MAX_BYTES = 64 * 1024;
const ECHO_REPLY_BYTES = 16 * 1024;
const ECHO_REPLY_BUFFER = SPEEDTEST_CHUNK.subarray(0, ECHO_REPLY_BYTES);

app.post('/api/speedtest/echo', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Content-Encoding', 'identity');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const start = performance.now();
  let receivedBytes = 0;
  let aborted = false;

  req.on('data', (chunk: Buffer) => {
    if (aborted) return;
    receivedBytes += chunk.length;
    if (receivedBytes > ECHO_MAX_BYTES) {
      aborted = true;
      res.status(413).end();
      req.destroy();
    }
  });

  req.once('end', () => {
    if (aborted) return;
    const durationMs = Math.max(1, Math.round(performance.now() - start));
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(ECHO_REPLY_BYTES));
    res.setHeader('X-Echo-Received-Bytes', String(receivedBytes));
    res.setHeader('X-Echo-Duration-Ms', String(durationMs));
    res.end(ECHO_REPLY_BUFFER);
  });

  req.once('error', () => {
    if (!aborted && !res.headersSent) {
      res.status(500).end();
    }
  });
});

app.post('/api/probe', async (req, res) => {
  const { id, label, host, port, path: reqPath, method } = req.body ?? {};
  if (typeof host !== 'string' || !host.trim()) {
    res.status(400).json({ error: 'Host is required.' });
    return;
  }
  const result = await runSingleProbe({
    id: typeof id === 'string' ? id : undefined,
    label: typeof label === 'string' ? label : undefined,
    host,
    port: typeof port === 'number' ? port : Number(port) || 443,
    path: typeof reqPath === 'string' ? reqPath.slice(0, 128) : '/',
    method,
  });
  res.json(result);
});

app.post('/api/scan', async (req, res) => {
  const targets = req.body?.targets;
  const method: ProbeMethod =
    req.body?.method === 'tcp' || req.body?.method === 'tls' ? req.body.method : 'https';

  if (!Array.isArray(targets) || targets.length === 0) {
    res.status(400).json({ error: 'Provide at least one target to scan.' });
    return;
  }

  const sliced = targets.slice(0, MAX_SCAN_TARGETS).filter((t) => typeof t?.host === 'string');
  if (sliced.length === 0) {
    res.status(400).json({ error: 'No valid targets provided.' });
    return;
  }

  const results = await Promise.all(
    sliced.map((t) =>
      runSingleProbe({
        id: typeof t.id === 'string' ? t.id : undefined,
        label: typeof t.label === 'string' ? t.label : undefined,
        host: t.host,
        port: typeof t.port === 'number' ? t.port : Number(t.port) || 443,
        path: typeof t.path === 'string' ? t.path.slice(0, 128) : '/',
        method,
      })
    )
  );

  res.json({ results, scannedAt: new Date().toISOString() });
});

app.post('/api/dns/test', async (req, res) => {
  const rawProvider = typeof req.body?.provider === 'string' ? req.body.provider : 'cloudflare';
  const rawProtocol = req.body?.protocol === 'dot' ? 'dot' : 'doh';
  const rawCustomUrl = typeof req.body?.customUrl === 'string' ? req.body.customUrl.trim() : '';

  let targetHost = 'cloudflare-dns.com';
  let targetPort = 443;
  let targetMethod: ProbeMethod = 'https';

  if (rawProvider === 'google') {
    targetHost = 'dns.google';
    targetPort = 443;
    targetMethod = 'https';
  } else if (rawProvider === 'quad9') {
    targetHost = 'dns.quad9.net';
    targetPort = 5053;
    targetMethod = 'tls';
  } else if (rawProvider === 'custom') {
    if (!rawCustomUrl) {
      res.status(400).json({ ok: false, rttMs: null, error: 'Custom DNS URL is required.' });
      return;
    }
    if (rawProtocol === 'doh') {
      try {
        const parsed = new URL(rawCustomUrl);
        if (parsed.protocol !== 'https:' || !parsed.hostname) {
          throw new Error('Invalid DoH URL');
        }
        targetHost = parsed.hostname;
        targetPort = parsed.port ? clampPort(Number(parsed.port), 443) : 443;
        targetMethod = 'https';
      } catch {
        res.status(400).json({ ok: false, rttMs: null, error: 'Invalid https:// DoH URL.' });
        return;
      }
    } else {
      const stripped = rawCustomUrl.replace(/^tls:\/\//i, '').split('/')[0];
      const [h, p] = stripped.split(':');
      if (!h) {
        res.status(400).json({ ok: false, rttMs: null, error: 'Invalid DoT host.' });
        return;
      }
      targetHost = h;
      targetPort = p ? clampPort(Number(p), 853) : 853;
      targetMethod = 'tls';
    }
  }

  const probe = await runSingleProbe({
    id: `dns-test-${targetHost}:${targetPort}`,
    label: `DNS (${rawProvider})`,
    host: targetHost,
    port: targetPort,
    path: '/',
    method: targetMethod,
  });

  const ok = probe.status === 'healthy' || probe.status === 'challenge';
  res.json({
    ok,
    host: probe.host,
    port: probe.port,
    protocol: rawProvider === 'custom' ? rawProtocol : 'doh',
    resolvedIp: probe.resolvedIp,
    rttMs: probe.rttMs,
    status: probe.status,
    error: probe.error,
  });
});

app.get('/api/doh', async (req, res) => {
  const rawDomain = typeof req.query.domain === 'string' ? req.query.domain.trim() : '';
  const rawType = typeof req.query.type === 'string' ? req.query.type.trim().toUpperCase() : 'A';
  const rawProvider = typeof req.query.provider === 'string' ? req.query.provider.trim() : 'cloudflare';

  if (!isValidDomainName(rawDomain)) {
    res.status(400).json({ error: 'Invalid domain name.' });
    return;
  }
  const recordType = ALLOWED_DOH_TYPES.has(rawType) ? rawType : 'A';
  const provider: Exclude<DohProviderKey, 'custom'> =
    rawProvider === 'google' || rawProvider === 'quad9' ? rawProvider : 'cloudflare';

  const baseUrl = DOH_URLS[provider];
  const queryUrl = `${baseUrl}?name=${encodeURIComponent(rawDomain)}&type=${encodeURIComponent(recordType)}`;
  const start = performance.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    const response = await fetch(queryUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/dns-json',
        'User-Agent': 'AamozaVPN-DoH/2.0',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    const rttMs = Math.round(performance.now() - start);
    if (!response.ok) {
      res.status(502).json({
        provider,
        domain: rawDomain,
        recordType,
        status: response.status,
        rttMs,
        answers: [],
        error: `DoH provider returned HTTP ${response.status}`,
      });
      return;
    }

    const payload = (await response.json()) as {
      Status?: number;
      Answer?: Array<{ name: string; type: number; TTL: number; data: string }>;
    };

    res.json({
      provider,
      domain: rawDomain,
      recordType,
      status: payload.Status ?? 0,
      rttMs,
      answers: Array.isArray(payload.Answer) ? payload.Answer.slice(0, 32) : [],
    });
  } catch (err) {
    const rttMs = Math.round(performance.now() - start);
    res.status(504).json({
      provider,
      domain: rawDomain,
      recordType,
      status: -1,
      rttMs,
      answers: [],
      error: err instanceof Error ? err.message : 'DoH query failed',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aamoza VPN server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Aamoza VPN server:', err);
  process.exit(1);
});
