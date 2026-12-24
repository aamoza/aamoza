import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Shield, Trash2, X } from 'lucide-react';
import {
  generateDockerCompose,
  generateJsonConfig,
  generateYamlConfig,
} from '../utils/configGenerator';
import { buildAamozaUri, clampMtu, isValidCidr, parseAamozaUri } from '../utils/network';
import { clampBandwidthMbps, clampIntervalSec } from '../utils/speedtest';
import type { AppTranslations } from '../utils/i18n';
import type {
  AamozaProtocolId,
  HybridStackConfig,
  HysteriaCongestionControl,
  Language,
  ProbeResult,
  RoutingConfig,
  SavedCombination,
  ServerNode,
  TransportOrderOption,
  TuicCongestionControl,
} from '../utils/types';
import { CopyDownloadButtons } from './CopyDownloadButtons';

interface ComposeViewProps {
  t: AppTranslations;
  lang: Language;
  selectedServer: ServerNode;
  selectedCdnHost: string;
  selectedPort: number;
  selectedProtocol: AamozaProtocolId;
  stack: HybridStackConfig;
  routing: RoutingConfig;
  cdnResults: ProbeResult[];
  savedCombos: SavedCombination[];
  onChangeStack: (next: HybridStackConfig) => void;
  onChangeRouting: (next: RoutingConfig) => void;
  onSaveCombo: (combo: SavedCombination) => void;
  onApplyCombo: (combo: SavedCombination) => void;
  onDeleteCombo: (id: string) => void;
  onImportUri: (parsed: { host: string; port: number; sni: string; protocol: AamozaProtocolId; mtu: number }) => void;
}

export function ComposeView({
  t,
  lang,
  selectedServer,
  selectedCdnHost,
  selectedPort,
  selectedProtocol,
  stack,
  routing,
  cdnResults,
  savedCombos,
  onChangeStack,
  onChangeRouting,
  onSaveCombo,
  onApplyCombo,
  onDeleteCombo,
  onImportUri,
}: ComposeViewProps) {
  const [exportFmt, setExportFmt] = useState<'json' | 'yaml' | 'docker'>('json');
  const [importInput, setImportInput] = useState('');
  const [importMsg, setImportMsg] = useState('');
  const [domainInput, setDomainInput] = useState('');
  const [cidrInput, setCidrInput] = useState('');
  const [appInput, setAppInput] = useState('');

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

  const exportText =
    exportFmt === 'json'
      ? generateJsonConfig(selectedServer, selectedCdnHost, selectedPort, selectedProtocol, stack, routing, cdnResults)
      : exportFmt === 'yaml'
      ? generateYamlConfig(selectedServer, selectedCdnHost, selectedPort, selectedProtocol, stack, routing, cdnResults)
      : generateDockerCompose(selectedServer, selectedCdnHost, selectedPort, selectedProtocol, stack, routing);

  const layerToggles: Array<{ key: keyof HybridStackConfig; label: string }> = [
    { key: 'edgeEnabled', label: t.compose.edgeLayer },
    { key: 'frontEnabled', label: t.compose.frontLayer },
    { key: 'dnsTunnelEnabled', label: t.compose.dnsLayer },
    { key: 'fragmentEnabled', label: t.compose.fragmentLayer },
    { key: 'anti406Enabled', label: t.compose.anti406Layer },
    { key: 'multipathDns', label: t.compose.multipathLayer },
    { key: 'autoFailover', label: t.compose.autoFailover },
    { key: 'silentRefresh', label: t.compose.silentRefresh },
  ];

  const moveOrder = (idx: number, delta: -1 | 1) => {
    const next = [...stack.protocolOrder];
    const target = idx + delta;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    onChangeStack({ ...stack, protocolOrder: next as TransportOrderOption[] });
  };

  const handleSaveCombo = () => {
    const match = cdnResults.find(
      (r) => (r.resolvedIp || r.host) === selectedCdnHost && r.port === selectedPort
    );
    onSaveCombo({
      id: `combo-${Date.now()}`,
      name: `${selectedServer.flag} ${lang === 'fa' ? selectedServer.countryFa : selectedServer.countryEn} · ${selectedCdnHost}:${selectedPort}`,
      serverId: selectedServer.id,
      serverLabel: lang === 'fa' ? selectedServer.countryFa : selectedServer.countryEn,
      cdnHost: selectedCdnHost,
      port: selectedPort,
      protocol: selectedProtocol,
      uri: activeUri,
      rttMs: match?.rttMs ?? null,
      createdAt: new Date().toISOString(),
    });
  };

  const handleImport = () => {
    const res = parseAamozaUri(importInput);
    if (!res.valid || !res.host || !res.port || !res.protocol || !res.sni || !res.mtu) {
      setImportMsg(res.error || 'Invalid URI');
      return;
    }
    setImportMsg('');
    onImportUri({
      host: res.host,
      port: res.port,
      sni: res.sni,
      protocol: res.protocol,
      mtu: res.mtu,
    });
    setImportInput('');
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
          {t.compose.title}
        </h1>
        <button
          type="button"
          onClick={handleSaveCombo}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{t.compose.saveCombo}</span>
        </button>
      </div>

      {/* Layer switches + tuning */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.compose.layersTitle}
          </h2>
          <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
            {layerToggles.map((item) => {
              const checked = Boolean(stack[item.key]);
              return (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      onChangeStack({ ...stack, [item.key]: e.target.checked })
                    }
                    className="w-4 h-4 rounded border-slate-400 text-sky-600 accent-sky-600"
                  />
                </label>
              );
            })}
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">{t.compose.mtuLabel}</span>
              <span className="font-mono tabular-nums text-sky-600 dark:text-sky-400 font-semibold">{stack.mtu}</span>
            </div>
            <input
              type="range"
              aria-label={t.compose.mtuLabel}
              min={1200}
              max={1500}
              step={10}
              value={stack.mtu}
              onChange={(e) => onChangeStack({ ...stack, mtu: clampMtu(Number(e.target.value)) })}
              className="w-full accent-sky-600 cursor-pointer"
            />
          </div>

          <label className="block space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span>{t.compose.sniLabel}</span>
            <input
              type="text"
              dir="ltr"
              value={stack.customSni}
              onChange={(e) => onChangeStack({ ...stack, customSni: e.target.value })}
              placeholder={selectedServer.host}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </label>

          <label className="block space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span>{t.compose.upstreamLabel}</span>
            <input
              type="text"
              dir="ltr"
              value={stack.upstreamProxy}
              onChange={(e) => onChangeStack({ ...stack, upstreamProxy: e.target.value })}
              placeholder="socks5://127.0.0.1:10808"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </label>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
              {t.compose.protocolOrder}
            </span>
            <div className="space-y-1.5">
              {stack.protocolOrder.map((p, idx) => (
                <div
                  key={p}
                  className="flex items-center justify-between px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-slate-950/60 text-xs font-mono"
                >
                  <span className="uppercase inline-flex items-center gap-1.5" dir="ltr">
                    <span className="text-slate-400">{idx + 1}.</span>
                    <span>{p}</span>
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveOrder(idx, -1)}
                      aria-label={`Move ${p} up`}
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === stack.protocolOrder.length - 1}
                      onClick={() => moveOrder(idx, 1)}
                      aria-label={`Move ${p} down`}
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Standalone Extreme-Stability Protocol: Aamoza Fortress */}
      <div className="p-5 rounded-2xl border border-amber-500/40 bg-amber-500/[0.04] dark:bg-amber-500/[0.05] space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-amber-500/15 text-amber-500 shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              {t.compose.fortressTitle}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.compose.fortressSubtitle}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="block truncate">{t.compose.fortressMtu}</span>
            <input
              type="number"
              dir="ltr"
              min={1200}
              max={1420}
              value={stack.fortress.mtu}
              onChange={(e) =>
                onChangeStack({
                  ...stack,
                  fortress: {
                    ...stack.fortress,
                    mtu: clampIntervalSec(Number(e.target.value), 1200, 1420, 1200),
                  },
                })
              }
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-amber-500/30 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="block truncate">{t.compose.fortressChunk}</span>
            <input
              type="number"
              dir="ltr"
              min={12}
              max={128}
              value={stack.fortress.fragmentChunkBytes}
              onChange={(e) =>
                onChangeStack({
                  ...stack,
                  fortress: {
                    ...stack.fortress,
                    fragmentChunkBytes: clampIntervalSec(Number(e.target.value), 12, 128, 24),
                  },
                })
              }
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-amber-500/30 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="block truncate">{t.compose.fortressLanes}</span>
            <input
              type="number"
              dir="ltr"
              min={2}
              max={5}
              value={stack.fortress.redundantLanes}
              onChange={(e) =>
                onChangeStack({
                  ...stack,
                  fortress: {
                    ...stack.fortress,
                    redundantLanes: clampIntervalSec(Number(e.target.value), 2, 5, 3),
                  },
                })
              }
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-amber-500/30 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="block truncate">{t.compose.fortressKeepalive}</span>
            <input
              type="number"
              dir="ltr"
              min={4}
              max={30}
              value={stack.fortress.keepaliveSec}
              onChange={(e) =>
                onChangeStack({
                  ...stack,
                  fortress: {
                    ...stack.fortress,
                    keepaliveSec: clampIntervalSec(Number(e.target.value), 4, 30, 8),
                  },
                })
              }
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-amber-500/30 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="block truncate">{t.compose.fortressRetries}</span>
            <input
              type="number"
              dir="ltr"
              min={2}
              max={10}
              value={stack.fortress.retryBudget}
              onChange={(e) =>
                onChangeStack({
                  ...stack,
                  fortress: {
                    ...stack.fortress,
                    retryBudget: clampIntervalSec(Number(e.target.value), 2, 10, 5),
                  },
                })
              }
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-amber-500/30 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="block truncate">{t.compose.fortressMaxLoss}</span>
            <input
              type="number"
              dir="ltr"
              min={5}
              max={50}
              value={stack.fortress.maxLossPercent}
              onChange={(e) =>
                onChangeStack({
                  ...stack,
                  fortress: {
                    ...stack.fortress,
                    maxLossPercent: clampIntervalSec(Number(e.target.value), 5, 50, 20),
                  },
                })
              }
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg border border-amber-500/30 bg-white dark:bg-slate-950"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          {[
            { key: 'strictHttp11' as const, label: t.compose.fortressStrictH11 },
            { key: 'dnsFallbackFirst' as const, label: t.compose.fortressDnsFirst },
            { key: 'autoSwitchOnLoss' as const, label: t.compose.fortressAutoSwitch },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-amber-500/25 bg-white/80 dark:bg-slate-950/70 text-xs text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <span className="truncate">{item.label}</span>
              <input
                type="checkbox"
                checked={stack.fortress[item.key]}
                onChange={(e) =>
                  onChangeStack({
                    ...stack,
                    fortress: { ...stack.fortress, [item.key]: e.target.checked },
                  })
                }
                className="w-4 h-4 shrink-0 accent-amber-500"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Advanced QUIC Transport Tuning: Hysteria2 & TUIC */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t.compose.quicTitle}
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Hysteria2 Panel */}
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono" dir="ltr">
                {t.compose.hysteriaTitle}
              </span>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <span>{t.compose.enabledLabel}</span>
                <input
                  type="checkbox"
                  checked={stack.hysteria2.enabled}
                  onChange={(e) =>
                    onChangeStack({
                      ...stack,
                      hysteria2: { ...stack.hysteria2, enabled: e.target.checked },
                    })
                  }
                  className="w-4 h-4 rounded border-slate-400 accent-sky-600"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-slate-600 dark:text-slate-400 block">
                {t.compose.congestionControl}
              </span>
              <div className="grid grid-cols-3 gap-1.5" dir="ltr">
                {(['brutal', 'bbr', 'cubic'] as HysteriaCongestionControl[]).map((cc) => (
                  <button
                    key={cc}
                    type="button"
                    onClick={() =>
                      onChangeStack({
                        ...stack,
                        hysteria2: { ...stack.hysteria2, congestionControl: cc },
                      })
                    }
                    className={`py-1.5 rounded-lg text-xs font-mono uppercase border transition-colors cursor-pointer ${
                      stack.hysteria2.congestionControl === cc
                        ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {cc}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="block">{t.compose.upMbps}</span>
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  max={2000}
                  value={stack.hysteria2.upMbps}
                  onChange={(e) =>
                    onChangeStack({
                      ...stack,
                      hysteria2: {
                        ...stack.hysteria2,
                        upMbps: clampBandwidthMbps(Number(e.target.value), stack.hysteria2.upMbps),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="block">{t.compose.downMbps}</span>
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  max={2000}
                  value={stack.hysteria2.downMbps}
                  onChange={(e) =>
                    onChangeStack({
                      ...stack,
                      hysteria2: {
                        ...stack.hysteria2,
                        downMbps: clampBandwidthMbps(Number(e.target.value), stack.hysteria2.downMbps),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="block">{t.compose.obfsType}</span>
                <select
                  value={stack.hysteria2.obfsType}
                  onChange={(e) =>
                    onChangeStack({
                      ...stack,
                      hysteria2: {
                        ...stack.hysteria2,
                        obfsType: e.target.value === 'none' ? 'none' : 'salamander',
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="salamander">salamander</option>
                  <option value="none">none</option>
                </select>
              </label>

              <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="block">{t.compose.hopInterval}</span>
                <input
                  type="number"
                  dir="ltr"
                  min={10}
                  max={120}
                  value={stack.hysteria2.hopIntervalSec}
                  onChange={(e) =>
                    onChangeStack({
                      ...stack,
                      hysteria2: {
                        ...stack.hysteria2,
                        hopIntervalSec: clampIntervalSec(Number(e.target.value), 10, 120, 30),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>
          </div>

          {/* TUIC Panel */}
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono" dir="ltr">
                {t.compose.tuicTitle}
              </span>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <span>{t.compose.enabledLabel}</span>
                <input
                  type="checkbox"
                  checked={stack.tuic.enabled}
                  onChange={(e) =>
                    onChangeStack({
                      ...stack,
                      tuic: { ...stack.tuic, enabled: e.target.checked },
                    })
                  }
                  className="w-4 h-4 rounded border-slate-400 accent-sky-600"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-slate-600 dark:text-slate-400 block">
                {t.compose.congestionControl}
              </span>
              <div className="grid grid-cols-3 gap-1.5" dir="ltr">
                {(['bbr', 'cubic', 'new_reno'] as TuicCongestionControl[]).map((cc) => (
                  <button
                    key={cc}
                    type="button"
                    onClick={() =>
                      onChangeStack({
                        ...stack,
                        tuic: { ...stack.tuic, congestionControl: cc },
                      })
                    }
                    className={`py-1.5 rounded-lg text-xs font-mono uppercase border transition-colors cursor-pointer ${
                      stack.tuic.congestionControl === cc
                        ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {cc.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="block">{t.compose.udpRelayMode}</span>
                <select
                  value={stack.tuic.udpRelayMode}
                  onChange={(e) =>
                    onChangeStack({
                      ...stack,
                      tuic: {
                        ...stack.tuic,
                        udpRelayMode: e.target.value === 'quic' ? 'quic' : 'native',
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="native">native</option>
                  <option value="quic">quic</option>
                </select>
              </label>

              <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="block">{t.compose.alpnLabel}</span>
                <select
                  value={stack.tuic.alpn}
                  onChange={(e) =>
                    onChangeStack({
                      ...stack,
                      tuic: {
                        ...stack.tuic,
                        alpn: e.target.value === 'h3,h2' ? 'h3,h2' : 'h3',
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="h3">h3</option>
                  <option value="h3,h2">h3,h2</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 items-end">
              <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="block">{t.compose.heartbeat}</span>
                <input
                  type="number"
                  dir="ltr"
                  min={5}
                  max={60}
                  value={stack.tuic.heartbeatSec}
                  onChange={(e) =>
                    onChangeStack({
                      ...stack,
                      tuic: {
                        ...stack.tuic,
                        heartbeatSec: clampIntervalSec(Number(e.target.value), 5, 60, 15),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <span className="truncate"><bdi>{t.compose.zeroRtt}</bdi></span>
                <input
                  type="checkbox"
                  checked={stack.tuic.zeroRttHandshake}
                  onChange={(e) =>
                    onChangeStack({
                      ...stack,
                      tuic: { ...stack.tuic, zeroRttHandshake: e.target.checked },
                    })
                  }
                  className="w-4 h-4 shrink-0 rounded border-slate-400 accent-sky-600"
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Shareable aamoza:// URI + Import */}
      <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.compose.uriTitle}
          </h2>
          <CopyDownloadButtons
            content={activeUri}
            filename="aamoza-link.txt"
            copyLabel={t.settings.copy}
            copiedLabel={t.settings.copied}
            downloadLabel={t.settings.download}
          />
        </div>
        <div
          dir="ltr"
          className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-950 text-xs font-mono text-sky-700 dark:text-sky-300 break-all"
        >
          {activeUri}
        </div>
        <div className="flex gap-2 pt-1">
          <input
            type="text"
            dir="ltr"
            value={importInput}
            onChange={(e) => setImportInput(e.target.value)}
            placeholder={t.compose.importPlaceholder}
            className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={handleImport}
            className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            {t.compose.importBtn}
          </button>
        </div>
        {importMsg && <p className="text-xs text-rose-500">{importMsg}</p>}
      </div>

      {/* Saved Combinations */}
      {savedCombos.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.compose.savedTitle}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {savedCombos.map((combo) => (
              <div
                key={combo.id}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {combo.name}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400" dir="ltr">
                    {combo.protocol} {combo.rttMs != null ? `· ${combo.rttMs} ms` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onApplyCombo(combo)}
                    className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-xs font-medium cursor-pointer"
                  >
                    {t.compose.applyBtn}
                  </button>
                  <button
                    type="button"
                    aria-label={t.compose.deleteBtn}
                    onClick={() => onDeleteCombo(combo.id)}
                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Split Tunnel rules */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          {
            title: t.compose.domains,
            items: routing.bypassDomains,
            val: domainInput,
            setVal: setDomainInput,
            placeholder: '*.example.ir',
            onAdd: () => {
              const v = domainInput.trim().toLowerCase();
              if (!v || routing.bypassDomains.includes(v)) return;
              onChangeRouting({ ...routing, bypassDomains: [...routing.bypassDomains, v] });
              setDomainInput('');
            },
            onDel: (item: string) =>
              onChangeRouting({ ...routing, bypassDomains: routing.bypassDomains.filter((x) => x !== item) }),
          },
          {
            title: t.compose.cidrs,
            items: routing.bypassCidrs,
            val: cidrInput,
            setVal: setCidrInput,
            placeholder: '192.168.0.0/16',
            onAdd: () => {
              const v = cidrInput.trim();
              if (!isValidCidr(v) || routing.bypassCidrs.includes(v)) return;
              onChangeRouting({ ...routing, bypassCidrs: [...routing.bypassCidrs, v] });
              setCidrInput('');
            },
            onDel: (item: string) =>
              onChangeRouting({ ...routing, bypassCidrs: routing.bypassCidrs.filter((x) => x !== item) }),
          },
          {
            title: t.compose.apps,
            items: routing.bypassApps,
            val: appInput,
            setVal: setAppInput,
            placeholder: 'app.package.name',
            onAdd: () => {
              const v = appInput.trim();
              if (!v || routing.bypassApps.includes(v)) return;
              onChangeRouting({ ...routing, bypassApps: [...routing.bypassApps, v] });
              setAppInput('');
            },
            onDel: (item: string) =>
              onChangeRouting({ ...routing, bypassApps: routing.bypassApps.filter((x) => x !== item) }),
          },
        ].map((group) => (
          <div
            key={group.title}
            className="p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-2.5"
          >
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">{group.title}</h3>
            <div className="flex gap-1.5">
              <input
                type="text"
                dir="ltr"
                value={group.val}
                onChange={(e) => group.setVal(e.target.value)}
                placeholder={group.placeholder}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950"
              />
              <button
                type="button"
                aria-label={t.settings.add}
                onClick={group.onAdd}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <ul className="divide-y divide-slate-200 dark:divide-white/[0.06] max-h-32 overflow-y-auto">
              {group.items.map((item) => (
                <li key={item} className="flex items-center justify-between py-1.5 text-[11px] font-mono" dir="ltr">
                  <span className="truncate text-slate-700 dark:text-slate-300">{item}</span>
                  <button
                    type="button"
                    aria-label={`${t.compose.deleteBtn} ${item}`}
                    onClick={() => group.onDel(item)}
                    className="text-slate-400 hover:text-rose-500 p-0.5 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* Config Export */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.02]">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t.compose.exportTitle}
            </span>
            <div className="flex gap-1 p-0.5 rounded-lg bg-slate-200/80 dark:bg-white/[0.06]">
              {(['json', 'yaml', 'docker'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setExportFmt(fmt)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md uppercase cursor-pointer ${
                    exportFmt === fmt
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                      : 'text-slate-500'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>

          <CopyDownloadButtons
            content={exportText}
            filename={
              exportFmt === 'json'
                ? 'aamoza-config.json'
                : exportFmt === 'yaml'
                ? 'aamoza-config.yaml'
                : 'docker-compose.yml'
            }
            copyLabel={t.settings.copy}
            copiedLabel={t.settings.copied}
            downloadLabel={t.settings.download}
          />
        </div>
        <pre
          dir="ltr"
          className="p-4 text-[11px] leading-relaxed font-mono text-slate-800 dark:text-slate-200 bg-slate-50/40 dark:bg-slate-950 overflow-x-auto max-h-72"
        >
          {exportText}
        </pre>
      </div>
    </div>
  );
}
