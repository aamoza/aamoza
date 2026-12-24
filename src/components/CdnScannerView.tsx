import { useState } from 'react';
import { Check, Globe, Plus, RefreshCw, Trash2, Upload, Zap } from 'lucide-react';
import { AVAILABLE_PORTS, CDN_PROVIDERS, parseBulkCdnList } from '../utils/cdnPool';
import { isValidDomainName, isValidPublicHostInput, rankProbeResults } from '../utils/network';
import type { AppTranslations } from '../utils/i18n';
import type {
  CdnEndpoint,
  CdnProvider,
  DohProviderKey,
  DohResponse,
  Language,
  ProbeResult,
} from '../utils/types';

interface CdnScannerViewProps {
  t: AppTranslations;
  lang: Language;
  cdns: CdnEndpoint[];
  selectedPorts: number[];
  selectedCdnHost: string;
  selectedPort: number;
  cdnResults: ProbeResult[];
  scanProgress: { done: number; total: number } | null;
  isScanning: boolean;
  onTogglePort: (port: number) => void;
  onRunScan: (targets: CdnEndpoint[]) => void;
  onAutoCombine: () => void;
  onPickCdn: (host: string, port: number) => void;
  onAddCustomCdns: (items: CdnEndpoint[]) => void;
  onDeleteCustomCdn: (id: string) => void;
}

export function CdnScannerView({
  t,
  lang,
  cdns,
  selectedPorts,
  selectedCdnHost,
  selectedPort,
  cdnResults,
  scanProgress,
  isScanning,
  onTogglePort,
  onRunScan,
  onAutoCombine,
  onPickCdn,
  onAddCustomCdns,
  onDeleteCustomCdn,
}: CdnScannerViewProps) {
  const [provider, setProvider] = useState<CdnProvider | 'All'>('All');
  const [onlyHealthy, setOnlyHealthy] = useState(false);
  const [customHost, setCustomHost] = useState('');
  const [customError, setCustomError] = useState('');
  const [showBulk, setShowBulk] = useState(false);
  const [bulkText, setBulkText] = useState('');

  // Compact DoH tool
  const [dohDomain, setDohDomain] = useState('www.fastly.com');
  const [dohProvider, setDohProvider] = useState<DohProviderKey>('cloudflare');
  const [dohLoading, setDohLoading] = useState(false);
  const [dohResult, setDohResult] = useState<DohResponse | null>(null);

  const visibleCdns = cdns.filter((c) => (provider === 'All' ? true : c.provider === provider));
  const rankedResults = rankProbeResults(cdnResults).filter((r) => {
    if (onlyHealthy && r.status !== 'healthy') return false;
    if (provider === 'All') return true;
    const match = cdns.find((c) => c.host === r.host);
    return match ? match.provider === provider : false;
  });

  const handleAddSingle = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customHost.trim().replace(/^https?:\/\//i, '').split('/')[0];
    const [hostPart, portPart] = cleaned.split(':');
    if (!isValidPublicHostInput(hostPart || '')) {
      setCustomError(lang === 'fa' ? 'آدرس عمومی معتبر نیست.' : 'Invalid public host/IP.');
      return;
    }
    setCustomError('');
    const p = portPart ? Number(portPart) : selectedPort;
    onAddCustomCdns([
      {
        id: `custom-${hostPart.toLowerCase()}`,
        label: hostPart.toLowerCase(),
        host: hostPart.toLowerCase(),
        provider: 'Custom',
        defaultPort: Number.isInteger(p) && p >= 1 && p <= 65535 ? p : 443,
        supportsTls: p !== 80 && p !== 8080,
        custom: true,
      },
    ]);
    setCustomHost('');
  };

  const handleBulkImport = () => {
    const items = parseBulkCdnList(bulkText);
    if (items.length > 0) {
      onAddCustomCdns(items);
      setBulkText('');
      setShowBulk(false);
    }
  };

  const handleDohLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = dohDomain.trim().toLowerCase();
    if (!isValidDomainName(cleaned)) return;
    setDohLoading(true);
    try {
      const res = await fetch(
        `/api/doh?domain=${encodeURIComponent(cleaned)}&type=A&provider=${dohProvider}`
      );
      if (res.ok) {
        setDohResult((await res.json()) as DohResponse);
      }
    } finally {
      setDohLoading(false);
    }
  };

  const pct =
    scanProgress && scanProgress.total > 0
      ? Math.round((scanProgress.done / scanProgress.total) * 100)
      : 0;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header + Scan / Auto-Combine Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
            {t.cdn.title}
          </h1>
          <p className="text-xs text-sky-600 dark:text-sky-400 mt-1 flex flex-wrap items-center gap-1.5">
            <span>{t.cdn.activeLabel}:</span>
            <span className="font-mono tabular-nums" dir="ltr">
              {selectedCdnHost}:{selectedPort}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onAutoCombine}
            disabled={cdnResults.length === 0 || isScanning}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-50 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5 text-amber-500" />
            <span>{t.cdn.autoCombine}</span>
          </button>

          <button
            type="button"
            onClick={() => onRunScan(visibleCdns)}
            disabled={isScanning || visibleCdns.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? t.cdn.scanning : t.cdn.scanBtn}</span>
          </button>
        </div>
      </div>

      {/* Live Scan Progress Bar */}
      {isScanning && scanProgress && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums" dir="ltr">
            <span>{scanProgress.done} / {scanProgress.total}</span>
            <span>{pct}%</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full bg-sky-500 transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}

      {/* Multi-Port Combiner */}
      <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            {t.cdn.portsLabel}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums" dir="ltr">
            {visibleCdns.length} CDN × {selectedPorts.length} port
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {AVAILABLE_PORTS.map((port) => {
            const active = selectedPorts.includes(port);
            return (
              <button
                key={port}
                type="button"
                onClick={() => onTogglePort(port)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                  active
                    ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                    : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                }`}
              >
                {port}
              </button>
            );
          })}
        </div>
      </div>

      {/* Add Custom CDN + Bulk Import */}
      <div className="space-y-3">
        <form onSubmit={handleAddSingle} className="flex gap-2">
          <input
            type="text"
            dir="ltr"
            value={customHost}
            onChange={(e) => setCustomHost(e.target.value)}
            placeholder="104.18.32.7 / cdn.example.com"
            className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.cdn.addCustomBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowBulk((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.cdn.bulkToggle}</span>
          </button>
        </form>
        {customError && <p className="text-xs text-rose-500">{customError}</p>}

        {showBulk && (
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] space-y-3">
            <textarea
              dir="ltr"
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={t.cdn.bulkPlaceholder}
              className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="button"
              onClick={handleBulkImport}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium cursor-pointer"
            >
              {t.cdn.bulkImportBtn}
            </button>
          </div>
        )}
      </div>

      {/* Provider filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {CDN_PROVIDERS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setProvider(p)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                provider === p
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
              }`}
            >
              {p === 'All' ? t.cdn.providerAll : p}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={onlyHealthy}
            onChange={(e) => setOnlyHealthy(e.target.checked)}
            className="rounded border-slate-400 text-sky-600"
          />
          <span>{t.cdn.filterOnlyHealthy}</span>
        </label>
      </div>

      {/* Manual CDN Repository Chips */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pe-1">
        {visibleCdns.map((cdn) => {
          const isPicked = selectedCdnHost === cdn.host;
          return (
            <div
              key={cdn.id}
              className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border transition-colors ${
                isPicked
                  ? 'border-emerald-500/70 bg-emerald-500/[0.08]'
                  : 'border-slate-200 dark:border-white/[0.07] bg-white dark:bg-white/[0.02]'
              }`}
            >
              <button
                type="button"
                onClick={() => onPickCdn(cdn.host, cdn.defaultPort)}
                className="min-w-0 flex-1 text-start cursor-pointer"
              >
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {cdn.label}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                  {cdn.host} · {cdn.provider}
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                {isPicked && <Check className="w-3.5 h-3.5 text-emerald-500" />}
                {cdn.custom && (
                  <button
                    type="button"
                    aria-label={`Delete ${cdn.host}`}
                    onClick={() => onDeleteCustomCdn(cdn.id)}
                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Scan Results Table */}
      <div className="border border-slate-200 dark:border-white/[0.08] rounded-2xl bg-white dark:bg-white/[0.02] overflow-hidden">
        {rankedResults.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.cdn.noResults}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-slate-200 dark:border-white/[0.08] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-white/[0.02]">
                <tr>
                  <th className="py-2.5 px-4 text-start">{t.cdn.hostCol}</th>
                  <th className="py-2.5 px-4 text-start">{t.cdn.portCol}</th>
                  <th className="py-2.5 px-4 text-start">{t.cdn.statusCol}</th>
                  <th className="py-2.5 px-4 text-end">{t.cdn.rttCol}</th>
                  <th className="py-2.5 px-4 text-end">{t.cdn.actionCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {rankedResults.map((row) => {
                  const chosen =
                    selectedCdnHost === (row.resolvedIp || row.host) &&
                    selectedPort === row.port;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.025]">
                      <td className="py-2.5 px-4 text-start text-slate-900 dark:text-slate-100">
                        <span className="inline-block font-mono" dir="ltr">
                          {row.host}
                        </span>
                        {row.resolvedIp && row.resolvedIp !== row.host && (
                          <div className="text-start">
                            <span className="inline-block font-mono text-[10px] text-slate-400" dir="ltr">
                              {row.resolvedIp}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-start text-slate-600 dark:text-slate-300">
                        <span className="inline-block font-mono tabular-nums" dir="ltr">
                          {row.port}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-medium">
                        <span
                          className={
                            row.status === 'healthy'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : row.status === 'challenge'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }
                        >
                          {t.servers[row.status]}
                          {row.httpCode ? ` · ${row.httpCode}` : ''}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-end font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100" dir="ltr">
                        {row.rttMs != null ? `${row.rttMs} ms` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-end">
                        <button
                          type="button"
                          onClick={() => onPickCdn(row.resolvedIp || row.host, row.port)}
                          className={`px-3 py-1 rounded-lg font-medium whitespace-nowrap cursor-pointer ${
                            chosen
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                              : 'border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {chosen ? t.cdn.picked : t.cdn.manualPick}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Compact DoH Lookup */}
      <form
        onSubmit={handleDohLookup}
        className="p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Globe className="w-4 h-4 text-sky-500 shrink-0" />
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            {t.cdn.dohTitle}
          </span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            dir="ltr"
            value={dohDomain}
            onChange={(e) => setDohDomain(e.target.value)}
            placeholder={t.cdn.dohPlaceholder}
            className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <select
            aria-label="DoH provider"
            value={dohProvider}
            onChange={(e) => setDohProvider(e.target.value as DohProviderKey)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="cloudflare">1.1.1.1</option>
            <option value="google">8.8.8.8</option>
            <option value="quad9">9.9.9.9</option>
          </select>
          <button
            type="submit"
            disabled={dohLoading}
            className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
          >
            {t.cdn.dohBtn}
          </button>
        </div>
        {dohResult && dohResult.answers.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {dohResult.answers.map((ans, idx) => (
              <button
                key={`${ans.data}-${idx}`}
                type="button"
                onClick={() => onPickCdn(ans.data, selectedPort)}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-[11px] font-mono text-sky-600 dark:text-sky-400 hover:border-sky-500 cursor-pointer"
                dir="ltr"
              >
                {ans.data}
              </button>
            ))}
          </div>
        )}
      </form>
    </div>
  );
}
