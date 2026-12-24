import { useEffect, useState } from 'react';
import {
  Download,
  Globe,
  Layers,
  Power,
  Radar,
  Settings,
} from 'lucide-react';
import { playConnectSound, playDisconnectSound, playErrorSound } from './utils/audio';
import { BUILTIN_CDN_POOL, buildCdnPortMatrix } from './utils/cdnPool';
import { generateJsonConfig } from './utils/configGenerator';
import { appendConnectionError, buildDiagnosticReport } from './utils/diagnostics';
import { I18N } from './utils/i18n';
import { computeReconnectDelayMs, resolveKeepAliveIntervalMs } from './utils/keepAlive';
import { buildAamozaUri, selectBestEndpoint } from './utils/network';
import {
  DEFAULT_HYBRID_STACK,
  DEFAULT_KEEP_ALIVE,
  DEFAULT_ROUTING,
  DEFAULT_UI_PREFS,
  STORAGE_KEYS,
} from './utils/presets';
import { COUNTRY_SERVERS } from './utils/servers';
import { appendLatencyPoint, formatTimeLabel } from './utils/speedtest';
import { appendThroughputPoint, computeBytesPerSec } from './utils/throughput';
import type {
  AamozaProtocolId,
  CdnEndpoint,
  ConnectionErrorEntry,
  ConnectionStatus,
  HybridStackConfig,
  KeepAliveConfig,
  Language,
  LatencyPoint,
  NavTab,
  ProbeResult,
  RoutingConfig,
  SavedCombination,
  SpeedTestResult,
  ThemeMode,
  ThroughputPoint,
  UiPreferences,
} from './utils/types';
import { CdnScannerView } from './components/CdnScannerView';
import { ComposeView } from './components/ComposeView';
import { ConnectView } from './components/ConnectView';
import { triggerFileDownload } from './components/CopyDownloadButtons';
import { ServersView } from './components/ServersView';
import { SettingsView } from './components/SettingsView';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function AamozaMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <rect width="24" height="24" rx="7" className="fill-sky-600" />
      <path
        d="M12 5.5L6.5 17.5H9.2L10.35 14.9H13.65L14.8 17.5H17.5L12 5.5ZM11.2 12.8L12 10.6L12.8 12.8H11.2Z"
        className="fill-white"
      />
    </svg>
  );
}

export default function App() {
  const [lang, setLang] = useState<Language>(() => readStorage<Language>(STORAGE_KEYS.lang, 'fa'));
  const [theme, setTheme] = useState<ThemeMode>(() => readStorage<ThemeMode>(STORAGE_KEYS.theme, 'dark'));
  const [activeTab, setActiveTab] = useState<NavTab>('connect');

  const [selectedServerId, setSelectedServerId] = useState<string>(() =>
    readStorage<string>(STORAGE_KEYS.selectedServerId, COUNTRY_SERVERS[0].id)
  );
  const [selectedCdnHost, setSelectedCdnHost] = useState<string>(() =>
    readStorage<string>(STORAGE_KEYS.selectedCdnHost, BUILTIN_CDN_POOL[0].host)
  );
  const [selectedPort, setSelectedPort] = useState<number>(() =>
    readStorage<number>(STORAGE_KEYS.selectedPort, 443)
  );
  const [selectedProtocol, setSelectedProtocol] = useState<AamozaProtocolId>(() =>
    readStorage<AamozaProtocolId>(STORAGE_KEYS.selectedProtocol, 'cascade')
  );
  const [selectedPorts, setSelectedPorts] = useState<number[]>(() =>
    readStorage<number[]>(STORAGE_KEYS.selectedPorts, [443, 8443])
  );
  const [customCdns, setCustomCdns] = useState<CdnEndpoint[]>(() =>
    readStorage<CdnEndpoint[]>(STORAGE_KEYS.customCdns, [])
  );
  const [favorites, setFavorites] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.favoriteServers, ['de-fra', 'nl-ams'])
  );
  const [serverResults, setServerResults] = useState<Record<string, ProbeResult>>(() =>
    readStorage<Record<string, ProbeResult>>(STORAGE_KEYS.serverResults, {})
  );
  const [cdnResults, setCdnResults] = useState<ProbeResult[]>(() =>
    readStorage<ProbeResult[]>(STORAGE_KEYS.cdnResults, [])
  );
  const [stack, setStack] = useState<HybridStackConfig>(() => {
    const stored = readStorage<Partial<HybridStackConfig>>(STORAGE_KEYS.stack, DEFAULT_HYBRID_STACK);
    return {
      ...DEFAULT_HYBRID_STACK,
      ...stored,
      hysteria2: { ...DEFAULT_HYBRID_STACK.hysteria2, ...(stored.hysteria2 ?? {}) },
      tuic: { ...DEFAULT_HYBRID_STACK.tuic, ...(stored.tuic ?? {}) },
      fortress: { ...DEFAULT_HYBRID_STACK.fortress, ...(stored.fortress ?? {}) },
    };
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.soundEnabled, true)
  );
  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(() => ({
    ...DEFAULT_UI_PREFS,
    ...readStorage<Partial<UiPreferences>>(STORAGE_KEYS.uiPrefs, DEFAULT_UI_PREFS),
  }));
  const [keepAlive, setKeepAlive] = useState<KeepAliveConfig>(() => ({
    ...DEFAULT_KEEP_ALIVE,
    ...readStorage<Partial<KeepAliveConfig>>(STORAGE_KEYS.keepAlive, DEFAULT_KEEP_ALIVE),
  }));
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [routing, setRouting] = useState<RoutingConfig>(() => {
    const stored = readStorage<Partial<RoutingConfig>>(STORAGE_KEYS.routing, DEFAULT_ROUTING);
    return {
      ...DEFAULT_ROUTING,
      ...stored,
      customDnsProtocol: stored.customDnsProtocol === 'dot' ? 'dot' : 'doh',
    };
  });
  const [savedCombos, setSavedCombos] = useState<SavedCombination[]>(() =>
    readStorage<SavedCombination[]>(STORAGE_KEYS.savedCombos, [])
  );
  const [latencyHistory, setLatencyHistory] = useState<LatencyPoint[]>(() =>
    readStorage<LatencyPoint[]>(STORAGE_KEYS.latencyHistory, [])
  );
  const [throughputHistory, setThroughputHistory] = useState<ThroughputPoint[]>([]);
  const [isThroughputPaused, setIsThroughputPaused] = useState(false);
  const [lastSpeedTest, setLastSpeedTest] = useState<SpeedTestResult | null>(() =>
    readStorage<SpeedTestResult | null>(STORAGE_KEYS.speedTest, null)
  );
  const [connectionErrors, setConnectionErrors] = useState<ConnectionErrorEntry[]>(() =>
    readStorage<ConnectionErrorEntry[]>(STORAGE_KEYS.connectionErrors, [])
  );

  const [connStatus, setConnStatus] = useState<ConnectionStatus>('disconnected');
  const [connectedSince, setConnectedSince] = useState<number | null>(null);
  const [activePing, setActivePing] = useState<ProbeResult | null>(null);
  const [isTestingPing, setIsTestingPing] = useState(false);
  const [isPingingServers, setIsPingingServers] = useState(false);
  const [isScanningCdn, setIsScanningCdn] = useState(false);
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number } | null>(null);

  const t = I18N[lang];
  const allCdns = [...customCdns, ...BUILTIN_CDN_POOL];
  const selectedServer =
    COUNTRY_SERVERS.find((s) => s.id === selectedServerId) ?? COUNTRY_SERVERS[0];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    try { localStorage.setItem(STORAGE_KEYS.lang, JSON.stringify(lang)); } catch { /* ignore */ }
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try { localStorage.setItem(STORAGE_KEYS.theme, JSON.stringify(theme)); } catch { /* ignore */ }
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.neon = uiPrefs.neonAccent ? 'on' : 'off';
    root.dataset.glass = uiPrefs.glassBlur ? 'on' : 'off';
    root.dataset.density = uiPrefs.compactDensity ? 'compact' : 'comfortable';
    try { localStorage.setItem(STORAGE_KEYS.uiPrefs, JSON.stringify(uiPrefs)); } catch { /* ignore */ }
  }, [uiPrefs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.selectedServerId, JSON.stringify(selectedServerId));
      localStorage.setItem(STORAGE_KEYS.selectedCdnHost, JSON.stringify(selectedCdnHost));
      localStorage.setItem(STORAGE_KEYS.selectedPort, JSON.stringify(selectedPort));
      localStorage.setItem(STORAGE_KEYS.selectedProtocol, JSON.stringify(selectedProtocol));
      localStorage.setItem(STORAGE_KEYS.selectedPorts, JSON.stringify(selectedPorts));
      localStorage.setItem(STORAGE_KEYS.customCdns, JSON.stringify(customCdns));
      localStorage.setItem(STORAGE_KEYS.favoriteServers, JSON.stringify(favorites));
      localStorage.setItem(STORAGE_KEYS.serverResults, JSON.stringify(serverResults));
      localStorage.setItem(STORAGE_KEYS.cdnResults, JSON.stringify(cdnResults));
      localStorage.setItem(STORAGE_KEYS.stack, JSON.stringify(stack));
      localStorage.setItem(STORAGE_KEYS.routing, JSON.stringify(routing));
      localStorage.setItem(STORAGE_KEYS.savedCombos, JSON.stringify(savedCombos));
      localStorage.setItem(STORAGE_KEYS.latencyHistory, JSON.stringify(latencyHistory));
      localStorage.setItem(STORAGE_KEYS.speedTest, JSON.stringify(lastSpeedTest));
      localStorage.setItem(STORAGE_KEYS.soundEnabled, JSON.stringify(soundEnabled));
      localStorage.setItem(STORAGE_KEYS.connectionErrors, JSON.stringify(connectionErrors));
      localStorage.setItem(STORAGE_KEYS.keepAlive, JSON.stringify(keepAlive));
    } catch { /* ignore */ }
  }, [
    selectedServerId, selectedCdnHost, selectedPort, selectedProtocol,
    selectedPorts, customCdns, favorites, serverResults, cdnResults,
    stack, routing, savedCombos, latencyHistory, lastSpeedTest, soundEnabled,
    connectionErrors, keepAlive,
  ]);

  const recordLatencyPoint = (point: LatencyPoint) => {
    setLatencyHistory((prev) => appendLatencyPoint(prev, point, 24));
  };

  const recordError = (entry: Omit<ConnectionErrorEntry, 'id' | 'timestamp'>) => {
    setConnectionErrors((prev) =>
      appendConnectionError(prev, {
        ...entry,
        id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      })
    );
  };

  const probeSingle = async (host: string, port: number, label: string): Promise<ProbeResult> => {
    const res = await fetch('/api/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ host, port, label, method: 'https', path: '/' }),
    });
    return (await res.json()) as ProbeResult;
  };

  const buildFortressCandidates = (currentHost: string, currentPort: number) => {
    const seen = new Set<string>();
    const candidates: Array<{ host: string; port: number; label: string }> = [];
    const push = (host: string, port: number, label: string) => {
      const cleanHost = host.trim();
      if (!cleanHost) return;
      const key = `${cleanHost}:${port}`;
      if (seen.has(key)) return;
      seen.add(key);
      candidates.push({ host: cleanHost, port, label });
    };

    push(currentHost, currentPort, currentHost);
    const healthyCdns = cdnResults
      .filter((r) => r.status === 'healthy' || r.status === 'challenge')
      .sort((a, b) => (a.rttMs ?? 99999) - (b.rttMs ?? 99999));
    for (const r of healthyCdns) {
      push(r.resolvedIp || r.host, r.port, r.host);
    }
    push(selectedServer.host, selectedServer.port, selectedServer.countryEn);
    for (const srv of COUNTRY_SERVERS) {
      if (candidates.length >= 6) break;
      push(srv.host, srv.port, srv.countryEn);
    }
    return candidates;
  };

  // Live keep-alive heartbeat sampling while connected (respects user interval & Fortress cap)
  useEffect(() => {
    if (connStatus !== 'connected' || !keepAlive.enabled) return;
    let active = true;
    const isFortress = selectedProtocol === 'fortress';
    const intervalMs = resolveKeepAliveIntervalMs(keepAlive, isFortress);
    const recordFailure = (tag: string) => {
      recordLatencyPoint({
        id: `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        time: formatTimeLabel(),
        rttMs: null,
        failed: true,
        source: 'monitor',
      });
    };

    const sample = async () => {
      if (!active || document.hidden) return;
      try {
        const res = await fetch('/api/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            host: selectedCdnHost,
            port: selectedPort,
            label: selectedCdnHost,
            method: 'https',
            path: '/',
          }),
        });
        if (!active) return;
        if (!res.ok) {
          recordFailure('mon-http');
          recordError({
            source: 'monitor',
            protocol: selectedProtocol,
            host: selectedCdnHost,
            port: selectedPort,
            status: 'error',
            message: `HTTP ${res.status} during live monitor probe`,
          });
          return;
        }
        const result = (await res.json()) as ProbeResult;
        if (!active) return;
        setActivePing(result);
        const failed =
          result.rttMs == null ||
          result.status === 'blocked' ||
          result.status === 'timeout' ||
          result.status === 'error';
        if (failed) {
          recordFailure('mon-loss');
          recordError({
            source: 'monitor',
            protocol: selectedProtocol,
            host: selectedCdnHost,
            port: selectedPort,
            status: result.status,
            message: result.error || `Probe returned status ${result.status}`,
          });
          if (isFortress && stack.fortress.autoSwitchOnLoss) {
            const backups = buildFortressCandidates(selectedCdnHost, selectedPort).slice(1);
            for (const candidate of backups.slice(0, 2)) {
              if (!active) break;
              try {
                const retryRes = await fetch('/api/probe', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    host: candidate.host,
                    port: candidate.port,
                    label: candidate.label,
                    method: 'https',
                    path: '/',
                  }),
                });
                if (!retryRes.ok) continue;
                const retry = (await retryRes.json()) as ProbeResult;
                if (!active) break;
                if (retry.status === 'healthy' || retry.status === 'challenge') {
                  setSelectedCdnHost(candidate.host);
                  setSelectedPort(candidate.port);
                  setActivePing(retry);
                  if (retry.rttMs != null) {
                    recordLatencyPoint({
                      id: `mon-sw-${Date.now()}`,
                      time: formatTimeLabel(),
                      rttMs: retry.rttMs,
                      source: 'monitor',
                    });
                  }
                  break;
                }
              } catch {
                recordError({
                  source: 'failover',
                  protocol: selectedProtocol,
                  host: candidate.host,
                  port: candidate.port,
                  status: 'network',
                  message: 'Fortress backup lane probe failed',
                });
              }
            }
          }
        } else {
          recordLatencyPoint({
            id: `mon-${Date.now()}`,
            time: formatTimeLabel(),
            rttMs: result.rttMs,
            source: 'monitor',
          });
        }
      } catch (err) {
        if (active) {
          recordFailure('mon-err');
          recordError({
            source: 'monitor',
            protocol: selectedProtocol,
            host: selectedCdnHost,
            port: selectedPort,
            status: 'network',
            message: err instanceof Error ? err.message : 'Network error during monitor probe',
          });
        }
      }
    };
    const timer = setInterval(sample, intervalMs);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [connStatus, selectedCdnHost, selectedPort, selectedProtocol, stack.fortress.autoSwitchOnLoss, cdnResults, selectedServer, keepAlive]);

  // Automatic reconnection retry backoff when a session enters error state
  useEffect(() => {
    if (connStatus === 'connected' || connStatus === 'disconnected') {
      if (reconnectAttempt !== 0) setReconnectAttempt(0);
      return;
    }
    if (connStatus !== 'error' || !keepAlive.enabled) return;
    if (reconnectAttempt >= keepAlive.maxRetries) return;
    const delayMs = computeReconnectDelayMs(
      keepAlive.backoffStrategy,
      reconnectAttempt + 1,
      keepAlive.baseDelaySec
    );
    const timer = setTimeout(async () => {
      setReconnectAttempt((prev) => prev + 1);
      try {
        const retry = await probeSingle(selectedCdnHost, selectedPort, selectedCdnHost);
        if (retry.status === 'healthy' || retry.status === 'challenge') {
          setActivePing(retry);
          setConnStatus('connected');
          setConnectedSince(Date.now());
          setReconnectAttempt(0);
          if (soundEnabled) playConnectSound();
        }
      } catch {
        // Keep waiting for next backoff attempt
      }
    }, delayMs);
    return () => clearTimeout(timer);
  }, [connStatus, keepAlive, reconnectAttempt, selectedCdnHost, selectedPort, soundEnabled]);

  // Live incoming/outgoing B/s throughput monitor every 2 seconds while connected
  useEffect(() => {
    if (connStatus !== 'connected' || isThroughputPaused) return;
    let active = true;
    const ECHO_TX_BYTES = 16 * 1024;
    const txPayload = new Uint8Array(ECHO_TX_BYTES);
    for (let i = 0; i < txPayload.length; i += 256) txPayload[i] = (i / 256) & 0xff;

    const pulse = async () => {
      if (!active || document.hidden) return;
      try {
        const start = performance.now();
        const res = await fetch('/api/speedtest/echo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: txPayload,
          cache: 'no-store',
        });
        if (!res.ok || !active) return;
        const buf = await res.arrayBuffer();
        const totalMs = Math.max(1, performance.now() - start);
        const serverTxMs = Number(res.headers.get('X-Echo-Duration-Ms')) || totalMs / 2;
        const rxMs = Math.max(1, totalMs - serverTxMs / 2);
        const txMs = Math.max(1, serverTxMs);
        const rxBytesPerSec = computeBytesPerSec(buf.byteLength, rxMs);
        const txBytesPerSec = computeBytesPerSec(ECHO_TX_BYTES, txMs);
        if (!active) return;
        setThroughputHistory((prev) =>
          appendThroughputPoint(
            prev,
            {
              id: `tp-${Date.now()}`,
              time: formatTimeLabel(),
              rxBytesPerSec,
              txBytesPerSec,
            },
            24
          )
        );
      } catch {
        // Ignore transient echo errors
      }
    };

    void pulse();
    const timer = setInterval(pulse, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [connStatus, isThroughputPaused]);

  const activeUri = buildAamozaUri({
    name: `${selectedServer.countryEn} · ${selectedCdnHost}:${selectedPort}`,
    host: selectedCdnHost,
    port: selectedPort,
    sni: stack.customSni.trim() || selectedServer.host,
    protocol: selectedProtocol,
    mtu: stack.mtu,
    fragment: stack.fragmentEnabled,
    anti406: stack.anti406Enabled,
  });

  const handleToggleConnect = async () => {
    if (connStatus === 'connected' || connStatus === 'connecting') {
      setConnStatus('disconnected');
      setConnectedSince(null);
      if (soundEnabled) playDisconnectSound();
      return;
    }
    setConnStatus('connecting');
    try {
      if (selectedProtocol === 'fortress') {
        const laneLimit = Math.max(2, Math.min(4, stack.fortress.redundantLanes));
        const candidates = buildFortressCandidates(selectedCdnHost, selectedPort).slice(0, laneLimit);
        const settled = await Promise.allSettled(
          candidates.map(async (c) => ({
            candidate: c,
            result: await probeSingle(c.host, c.port, c.label),
          }))
        );
        let bestWin: { candidate: { host: string; port: number; label: string }; result: ProbeResult } | null = null;
        for (const entry of settled) {
          if (entry.status !== 'fulfilled') {
            recordLatencyPoint({
              id: `f-err-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              time: formatTimeLabel(),
              rttMs: null,
              failed: true,
              source: 'probe',
            });
            recordError({
              source: 'connect',
              protocol: 'fortress',
              host: selectedCdnHost,
              port: selectedPort,
              status: 'network',
              message: 'Fortress parallel lane rejected',
            });
            continue;
          }
          const { candidate, result } = entry.value;
          const ok = result.status === 'healthy' || result.status === 'challenge';
          if (ok && (!bestWin || (result.rttMs ?? 99999) < (bestWin.result.rttMs ?? 99999))) {
            bestWin = entry.value;
          } else if (!ok) {
            recordLatencyPoint({
              id: `f-loss-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              time: formatTimeLabel(),
              rttMs: null,
              failed: true,
              source: 'probe',
            });
            recordError({
              source: 'connect',
              protocol: 'fortress',
              host: candidate.host,
              port: candidate.port,
              status: result.status,
              message: result.error || `Fortress lane failed (${result.status})`,
            });
          }
        }
        if (bestWin) {
          setActivePing(bestWin.result);
          if (
            bestWin.candidate.host !== selectedCdnHost ||
            bestWin.candidate.port !== selectedPort
          ) {
            setSelectedCdnHost(bestWin.candidate.host);
            setSelectedPort(bestWin.candidate.port);
          }
          if (bestWin.result.rttMs != null) {
            recordLatencyPoint({
              id: `f-conn-${Date.now()}`,
              time: formatTimeLabel(),
              rttMs: bestWin.result.rttMs,
              source: 'probe',
            });
          }
          setConnStatus('connected');
          setConnectedSince(Date.now());
          if (soundEnabled) playConnectSound();
        } else {
          setConnStatus('error');
          if (soundEnabled) playErrorSound();
        }
        return;
      }

      const target = await probeSingle(selectedCdnHost, selectedPort, selectedCdnHost);
      setActivePing(target);
      if (target.rttMs != null && (target.status === 'healthy' || target.status === 'challenge')) {
        recordLatencyPoint({
          id: `conn-${Date.now()}`,
          time: formatTimeLabel(),
          rttMs: target.rttMs,
          source: 'probe',
        });
        setConnStatus('connected');
        setConnectedSince(Date.now());
        if (soundEnabled) playConnectSound();
      } else {
        recordLatencyPoint({
          id: `conn-loss-${Date.now()}`,
          time: formatTimeLabel(),
          rttMs: null,
          failed: true,
          source: 'probe',
        });
        recordError({
          source: 'connect',
          protocol: selectedProtocol,
          host: selectedCdnHost,
          port: selectedPort,
          status: target.status,
          message: target.error || `Primary probe failed (${target.status})`,
        });
        // Fallback probe directly on selected country server edge
        const fallback = await probeSingle(selectedServer.host, selectedServer.port, selectedServer.countryEn);
        setActivePing(fallback);
        if (fallback.rttMs != null && (fallback.status === 'healthy' || fallback.status === 'challenge')) {
          recordLatencyPoint({
            id: `fb-${Date.now()}`,
            time: formatTimeLabel(),
            rttMs: fallback.rttMs,
            source: 'probe',
          });
          setConnStatus('connected');
          setConnectedSince(Date.now());
          if (soundEnabled) playConnectSound();
        } else {
          recordLatencyPoint({
            id: `fb-loss-${Date.now()}`,
            time: formatTimeLabel(),
            rttMs: null,
            failed: true,
            source: 'probe',
          });
          recordError({
            source: 'failover',
            protocol: selectedProtocol,
            host: selectedServer.host,
            port: selectedServer.port,
            status: fallback.status,
            message: fallback.error || `Fallback probe failed (${fallback.status})`,
          });
          setConnStatus('error');
          if (soundEnabled) playErrorSound();
        }
      }
    } catch (err) {
      recordLatencyPoint({
        id: `conn-err-${Date.now()}`,
        time: formatTimeLabel(),
        rttMs: null,
        failed: true,
        source: 'probe',
      });
      recordError({
        source: 'connect',
        protocol: selectedProtocol,
        host: selectedCdnHost,
        port: selectedPort,
        status: 'network',
        message: err instanceof Error ? err.message : 'Network error during connect',
      });
      setConnStatus('error');
      if (soundEnabled) playErrorSound();
    }
  };

  const handlePingNow = async () => {
    setIsTestingPing(true);
    try {
      const result = await probeSingle(selectedCdnHost, selectedPort, selectedCdnHost);
      setActivePing(result);
      if (result.rttMs != null && result.status !== 'blocked' && result.status !== 'timeout' && result.status !== 'error') {
        recordLatencyPoint({
          id: `ping-${Date.now()}`,
          time: formatTimeLabel(),
          rttMs: result.rttMs,
          source: 'probe',
        });
      } else {
        recordLatencyPoint({
          id: `ping-loss-${Date.now()}`,
          time: formatTimeLabel(),
          rttMs: null,
          failed: true,
          source: 'probe',
        });
        recordError({
          source: 'ping',
          protocol: selectedProtocol,
          host: selectedCdnHost,
          port: selectedPort,
          status: result.status,
          message: result.error || `Manual ping failed (${result.status})`,
        });
      }
    } catch (err) {
      recordLatencyPoint({
        id: `ping-err-${Date.now()}`,
        time: formatTimeLabel(),
        rttMs: null,
        failed: true,
        source: 'probe',
      });
      recordError({
        source: 'ping',
        protocol: selectedProtocol,
        host: selectedCdnHost,
        port: selectedPort,
        status: 'network',
        message: err instanceof Error ? err.message : 'Network error during manual ping',
      });
    } finally {
      setIsTestingPing(false);
    }
  };

  const handlePingAllServers = async () => {
    setIsPingingServers(true);
    try {
      const chunkSize = 8;
      const merged: Record<string, ProbeResult> = { ...serverResults };
      for (let i = 0; i < COUNTRY_SERVERS.length; i += chunkSize) {
        const slice = COUNTRY_SERVERS.slice(i, i + chunkSize).map((s) => ({
          id: s.id,
          label: s.countryEn,
          host: s.host,
          port: s.port,
          path: '/',
        }));
        const res = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targets: slice, method: 'https' }),
        });
        if (res.ok) {
          const data = (await res.json()) as { results: ProbeResult[] };
          for (const r of data.results) merged[r.id] = r;
          setServerResults({ ...merged });
        }
      }
    } finally {
      setIsPingingServers(false);
    }
  };

  const handleScanCdns = async (targets: CdnEndpoint[]) => {
    const matrix = buildCdnPortMatrix(targets, selectedPorts, 40);
    if (matrix.length === 0) return;
    setIsScanningCdn(true);
    setScanProgress({ done: 0, total: matrix.length });
    const collected: ProbeResult[] = [];
    const chunkSize = 8;

    try {
      for (let i = 0; i < matrix.length; i += chunkSize) {
        const chunk = matrix.slice(i, i + chunkSize);
        const res = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targets: chunk, method: 'https' }),
        });
        if (res.ok) {
          const data = (await res.json()) as { results: ProbeResult[] };
          collected.push(...data.results);
          setCdnResults([...collected]);
        }
        setScanProgress({ done: Math.min(matrix.length, i + chunk.length), total: matrix.length });
      }
    } finally {
      setIsScanningCdn(false);
    }
  };

  const handleAutoCombineBest = () => {
    const best = selectBestEndpoint(cdnResults);
    if (!best) return;
    setSelectedCdnHost(best.resolvedIp || best.host);
    setSelectedPort(best.port);
    setActivePing(best);
  };

  const handleAutoBestOverall = async () => {
    setIsTestingPing(true);
    try {
      const sampleTargets = COUNTRY_SERVERS.slice(0, 6).map((s) => ({
        id: s.id,
        label: s.countryEn,
        host: s.host,
        port: s.port,
        path: '/',
      }));
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targets: sampleTargets, method: 'https' }),
      });
      if (res.ok) {
        const data = (await res.json()) as { results: ProbeResult[] };
        const map: Record<string, ProbeResult> = { ...serverResults };
        for (const r of data.results) map[r.id] = r;
        setServerResults(map);
        const best = selectBestEndpoint(data.results);
        if (best) {
          setSelectedServerId(best.id);
          setSelectedCdnHost(best.resolvedIp || best.host);
          setSelectedPort(best.port);
          setActivePing(best);
        }
      }
    } finally {
      setIsTestingPing(false);
    }
  };

  const handleQuickExport = () => {
    const json = generateJsonConfig(
      selectedServer,
      selectedCdnHost,
      selectedPort,
      selectedProtocol,
      stack,
      routing,
      cdnResults
    );
    triggerFileDownload(json, 'aamoza-vpn-config.json', 'application/json');
  };

  const handleExportDiagnostics = () => {
    const report = buildDiagnosticReport({
      status: connStatus,
      selectedProtocol,
      selectedServer,
      selectedCdnHost,
      selectedPort,
      activePing,
      latencyHistory,
      throughputHistory,
      connectionErrors,
      lastSpeedTest,
      routing,
      stack,
    });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    triggerFileDownload(
      JSON.stringify(report, null, 2),
      `aamoza-diagnostics-${stamp}.json`,
      'application/json'
    );
  };

  const handleResetAll = () => {
    Object.values(STORAGE_KEYS).forEach((k) => {
      try { localStorage.removeItem(k); } catch { /* ignore */ }
    });
    setSelectedServerId(COUNTRY_SERVERS[0].id);
    setSelectedCdnHost(BUILTIN_CDN_POOL[0].host);
    setSelectedPort(443);
    setSelectedProtocol('cascade');
    setSelectedPorts([443, 8443]);
    setCustomCdns([]);
    setServerResults({});
    setCdnResults([]);
    setStack(DEFAULT_HYBRID_STACK);
    setRouting(DEFAULT_ROUTING);
    setSavedCombos([]);
    setConnStatus('disconnected');
    setConnectedSince(null);
    setActivePing(null);
    setLatencyHistory([]);
    setThroughputHistory([]);
    setIsThroughputPaused(false);
    setLastSpeedTest(null);
    setSoundEnabled(true);
    setUiPrefs(DEFAULT_UI_PREFS);
    setKeepAlive(DEFAULT_KEEP_ALIVE);
    setReconnectAttempt(0);
    setConnectionErrors([]);
  };

  const navItems: Array<{ id: NavTab; icon: typeof Power; label: string }> = [
    { id: 'connect', icon: Power, label: t.nav.connect },
    { id: 'servers', icon: Globe, label: t.nav.servers },
    { id: 'cdn', icon: Radar, label: t.nav.cdn },
    { id: 'compose', icon: Layers, label: t.nav.compose },
    { id: 'settings', icon: Settings, label: t.nav.settings },
  ];

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-transparent text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col justify-between border-e border-slate-200/80 dark:border-white/[0.06] bg-white/90 dark:bg-[#090E19]/85 backdrop-blur sticky top-0 h-screen">
        <div className="space-y-7">
          <div className="flex items-center gap-2.5 px-5 pt-6">
            <AamozaMark />
            <span className="text-base font-bold tracking-tight whitespace-nowrap">
              {t.brand}
            </span>
          </div>
          <nav className="px-3 space-y-1" aria-label="Main navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const current = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={current ? 'page' : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    current
                      ? 'bg-sky-500/[0.13] text-sky-700 dark:text-sky-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={handleQuickExport}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.compose.exportTitle}</span>
          </button>
        </div>
      </aside>

      {/* Main Container */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Minimal Mobile/Desktop Header */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 border-b border-slate-200/80 dark:border-white/[0.06] bg-white/85 dark:bg-[#070B14]/85 backdrop-blur flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="lg:hidden">
              <AamozaMark />
            </span>
            <span className="text-sm font-bold whitespace-nowrap lg:hidden">
              {t.brand}
            </span>
            <span className="hidden lg:inline text-sm font-semibold text-slate-700 dark:text-slate-200">
              {t.nav[activeTab]}
            </span>
          </div>

          <button
            type="button"
            onClick={handleQuickExport}
            aria-label={t.compose.exportTitle}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.compose.exportTitle}</span>
          </button>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 pt-6 pb-24 lg:pb-10">
          {activeTab === 'connect' && (
            <ConnectView
              t={t}
              lang={lang}
              status={connStatus}
              connectedSince={connectedSince}
              selectedServer={selectedServer}
              selectedCdnHost={selectedCdnHost}
              selectedPort={selectedPort}
              selectedProtocol={selectedProtocol}
              activePing={activePing}
              isTestingPing={isTestingPing}
              latencyHistory={latencyHistory}
              throughputHistory={throughputHistory}
              isThroughputPaused={isThroughputPaused}
              lastSpeedTest={lastSpeedTest}
              activeUri={activeUri}
              onToggleConnect={handleToggleConnect}
              onPingNow={handlePingNow}
              onAutoBest={handleAutoBestOverall}
              onSelectProtocol={setSelectedProtocol}
              onNavigate={setActiveTab}
              onSpeedTestResult={setLastSpeedTest}
              onLatencySample={recordLatencyPoint}
              onClearLatency={() => setLatencyHistory([])}
              onToggleThroughputPause={() => setIsThroughputPaused((v) => !v)}
              onClearThroughput={() => setThroughputHistory([])}
            />
          )}

          {activeTab === 'servers' && (
            <ServersView
              t={t}
              lang={lang}
              servers={COUNTRY_SERVERS}
              selectedServerId={selectedServerId}
              selectedProtocol={selectedProtocol}
              favorites={favorites}
              serverResults={serverResults}
              isPinging={isPingingServers}
              onPingAll={handlePingAllServers}
              onSelectServer={(id) => {
                setSelectedServerId(id);
                const r = serverResults[id];
                if (r) setActivePing(r);
                setActiveTab('connect');
              }}
              onToggleFavorite={(id) =>
                setFavorites((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                )
              }
            />
          )}

          {activeTab === 'cdn' && (
            <CdnScannerView
              t={t}
              lang={lang}
              cdns={allCdns}
              selectedPorts={selectedPorts}
              selectedCdnHost={selectedCdnHost}
              selectedPort={selectedPort}
              cdnResults={cdnResults}
              scanProgress={scanProgress}
              isScanning={isScanningCdn}
              onTogglePort={(port) =>
                setSelectedPorts((prev) =>
                  prev.includes(port)
                    ? prev.length > 1
                      ? prev.filter((p) => p !== port)
                      : prev
                    : [...prev, port].sort((a, b) => a - b)
                )
              }
              onRunScan={handleScanCdns}
              onAutoCombine={handleAutoCombineBest}
              onPickCdn={(host, port) => {
                setSelectedCdnHost(host);
                setSelectedPort(port);
                const match = cdnResults.find(
                  (r) => (r.resolvedIp || r.host) === host && r.port === port
                );
                if (match) setActivePing(match);
              }}
              onAddCustomCdns={(items) =>
                setCustomCdns((prev) => {
                  const existing = new Set([...prev, ...BUILTIN_CDN_POOL].map((c) => c.host));
                  const fresh = items.filter((item) => !existing.has(item.host));
                  return [...fresh, ...prev];
                })
              }
              onDeleteCustomCdn={(id) =>
                setCustomCdns((prev) => prev.filter((c) => c.id !== id))
              }
            />
          )}

          {activeTab === 'compose' && (
            <ComposeView
              t={t}
              lang={lang}
              selectedServer={selectedServer}
              selectedCdnHost={selectedCdnHost}
              selectedPort={selectedPort}
              selectedProtocol={selectedProtocol}
              stack={stack}
              routing={routing}
              cdnResults={cdnResults}
              savedCombos={savedCombos}
              onChangeStack={setStack}
              onChangeRouting={setRouting}
              onSaveCombo={(combo) => setSavedCombos((prev) => [combo, ...prev])}
              onApplyCombo={(combo) => {
                setSelectedServerId(combo.serverId);
                setSelectedCdnHost(combo.cdnHost);
                setSelectedPort(combo.port);
                setSelectedProtocol(combo.protocol);
                setActiveTab('connect');
              }}
              onDeleteCombo={(id) => setSavedCombos((prev) => prev.filter((c) => c.id !== id))}
              onImportUri={(parsed) => {
                setSelectedCdnHost(parsed.host);
                setSelectedPort(parsed.port);
                setSelectedProtocol(parsed.protocol);
                setStack((prev) => ({ ...prev, customSni: parsed.sni, mtu: parsed.mtu }));
                setActiveTab('connect');
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              t={t}
              lang={lang}
              theme={theme}
              soundEnabled={soundEnabled}
              uiPrefs={uiPrefs}
              keepAlive={keepAlive}
              routing={routing}
              stack={stack}
              onChangeLang={setLang}
              onChangeTheme={setTheme}
              onChangeSound={setSoundEnabled}
              onChangeUiPrefs={setUiPrefs}
              onChangeKeepAlive={setKeepAlive}
              onChangeRouting={setRouting}
              onChangeStack={setStack}
              onExportBackup={handleQuickExport}
              onExportDiagnostics={handleExportDiagnostics}
              diagnosticErrorCount={connectionErrors.length}
              onResetAll={handleResetAll}
            />
          )}
        </main>

        {/* Native-feeling Mobile Bottom Navigation */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 px-2 border-t border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#090E19]/95 backdrop-blur grid grid-cols-5 items-center"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const current = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={current ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  current
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
