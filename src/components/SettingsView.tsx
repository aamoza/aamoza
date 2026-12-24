import { useState } from 'react';
import {
  Activity,
  Check,
  FileDown,
  Globe,
  Moon,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AAMOZA_CORE_MODULES } from '../utils/configGenerator';
import { formatBackoffSchedule } from '../utils/keepAlive';
import { isValidCustomDnsEndpoint } from '../utils/throughput';
import type { AppTranslations } from '../utils/i18n';
import type {
  BackoffStrategy,
  CustomDnsProtocol,
  DohProviderKey,
  HybridStackConfig,
  KeepAliveConfig,
  Language,
  RoutingConfig,
  ThemeMode,
  UiPreferences,
} from '../utils/types';
import { CopyDownloadButtons } from './CopyDownloadButtons';

interface SettingsViewProps {
  t: AppTranslations;
  lang: Language;
  theme: ThemeMode;
  soundEnabled: boolean;
  uiPrefs: UiPreferences;
  keepAlive: KeepAliveConfig;
  routing: RoutingConfig;
  stack: HybridStackConfig;
  onChangeLang: (lang: Language) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeSound: (enabled: boolean) => void;
  onChangeUiPrefs: (next: UiPreferences) => void;
  onChangeKeepAlive: (next: KeepAliveConfig) => void;
  onChangeRouting: (next: RoutingConfig) => void;
  onChangeStack: (next: HybridStackConfig) => void;
  onExportBackup: () => void;
  onExportDiagnostics: () => void;
  diagnosticErrorCount: number;
  onResetAll: () => void;
}

export function SettingsView({
  t,
  lang,
  theme,
  soundEnabled,
  uiPrefs,
  keepAlive,
  routing,
  stack,
  onChangeLang,
  onChangeTheme,
  onChangeSound,
  onChangeUiPrefs,
  onChangeKeepAlive,
  onChangeRouting,
  onChangeStack,
  onExportBackup,
  onExportDiagnostics,
  diagnosticErrorCount,
  onResetAll,
}: SettingsViewProps) {
  const [diagExported, setDiagExported] = useState(false);
  const [selectedModId, setSelectedModId] = useState(AAMOZA_CORE_MODULES[0].id);
  const [dnsTesting, setDnsTesting] = useState(false);
  const [dnsTestResult, setDnsTestResult] = useState<{
    ok: boolean;
    rttMs: number | null;
    host?: string;
    port?: number;
    error?: string | null;
  } | null>(null);

  const activeMod =
    AAMOZA_CORE_MODULES.find((m) => m.id === selectedModId) ?? AAMOZA_CORE_MODULES[0];

  const handleTestDns = async () => {
    setDnsTesting(true);
    setDnsTestResult(null);
    try {
      const res = await fetch('/api/dns/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: routing.dohProvider,
          protocol: routing.customDnsProtocol,
          customUrl: routing.customDohUrl,
        }),
      });
      const data = await res.json();
      setDnsTestResult({
        ok: Boolean(data.ok),
        rttMs: typeof data.rttMs === 'number' ? data.rttMs : null,
        host: data.host,
        port: data.port,
        error: data.error,
      });
    } catch {
      setDnsTestResult({ ok: false, rttMs: null, error: 'Network error' });
    } finally {
      setDnsTesting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
        {t.settings.title}
      </h1>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.settings.language}
            </span>
            <button
              type="button"
              onClick={() => onChangeLang(lang === 'fa' ? 'en' : 'fa')}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'fa' ? 'فارسی / EN' : 'EN / فارسی'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-white/[0.06]">
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.settings.theme}
            </span>
            <button
              type="button"
              onClick={() => onChangeTheme(theme === 'dark' ? 'light' : 'dark')}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium cursor-pointer"
            >
              {theme === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? t.settings.dark : t.settings.light}</span>
            </button>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-white/[0.06]">
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.settings.routingMode}
            </span>
            <select
              aria-label={t.settings.routingMode}
              value={routing.mode}
              onChange={(e) =>
                onChangeRouting({
                  ...routing,
                  mode: e.target.value as RoutingConfig['mode'],
                })
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-xs"
            >
              <option value="bypass-local">{t.settings.modeLocal}</option>
              <option value="global">{t.settings.modeGlobal}</option>
              <option value="whitelist">{t.settings.modeWhitelist}</option>
            </select>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-white/[0.06]">
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.settings.soundFeedback}
            </span>
            <button
              type="button"
              onClick={() => onChangeSound(!soundEnabled)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                soundEnabled
                  ? 'border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-500'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{lang === 'fa' ? (soundEnabled ? 'روشن' : 'خاموش') : soundEnabled ? 'On' : 'Off'}</span>
            </button>
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {t.settings.dohProvider}
              </span>
              <select
                aria-label={t.settings.dohProvider}
                value={routing.dohProvider}
                onChange={(e) =>
                  onChangeRouting({
                    ...routing,
                    dohProvider: e.target.value as DohProviderKey,
                  })
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-xs"
              >
                <option value="cloudflare">Cloudflare (1.1.1.1)</option>
                <option value="google">Google (8.8.8.8)</option>
                <option value="quad9">Quad9 (9.9.9.9)</option>
                <option value="custom">{t.settings.dnsCustomOption}</option>
              </select>
            </div>

            {routing.dohProvider === 'custom' && (
              <div className="p-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-slate-950/60 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    {t.settings.dnsProtocol}
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/10 overflow-hidden" dir="ltr">
                    {(['doh', 'dot'] as CustomDnsProtocol[]).map((proto) => (
                      <button
                        key={proto}
                        type="button"
                        onClick={() =>
                          onChangeRouting({
                            ...routing,
                            customDnsProtocol: proto,
                          })
                        }
                        className={`px-3 py-1 text-[11px] font-mono uppercase cursor-pointer ${
                          routing.customDnsProtocol === proto
                            ? 'bg-sky-600 text-white font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        {proto}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.settings.dnsCustomUrl}
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    value={routing.customDohUrl}
                    onChange={(e) =>
                      onChangeRouting({
                        ...routing,
                        customDohUrl: e.target.value,
                      })
                    }
                    placeholder={
                      routing.customDnsProtocol === 'doh'
                        ? 'https://dns.quad9.net/dns-query'
                        : 'tls://dns.quad9.net:853'
                    }
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>

                {routing.customDohUrl.trim() && (
                  <p
                    className={`text-[11px] ${
                      isValidCustomDnsEndpoint(routing.customDohUrl, routing.customDnsProtocol)
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-500'
                    }`}
                  >
                    {isValidCustomDnsEndpoint(routing.customDohUrl, routing.customDnsProtocol)
                      ? t.settings.dnsValid
                      : t.settings.dnsInvalid}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleTestDns}
                disabled={dnsTesting || (routing.dohProvider === 'custom' && !routing.customDohUrl.trim())}
                data-testid="dns-test-button"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${dnsTesting ? 'animate-spin' : ''}`} />
                <span>{dnsTesting ? t.settings.dnsTesting : t.settings.dnsTestBtn}</span>
              </button>

              {dnsTestResult && (
                <span
                  data-testid="dns-test-result"
                  dir="ltr"
                  className={`text-xs font-mono tabular-nums font-semibold ${
                    dnsTestResult.ok
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-500'
                  }`}
                >
                  {dnsTestResult.ok
                    ? `${dnsTestResult.rttMs ?? '—'} ms · ${dnsTestResult.host}:${dnsTestResult.port}`
                    : dnsTestResult.error || 'Failed'}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-white/[0.06]">
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.settings.fingerprint}
            </span>
            <select
              aria-label={t.settings.fingerprint}
              value={stack.tlsFingerprint}
              onChange={(e) =>
                onChangeStack({
                  ...stack,
                  tlsFingerprint: e.target.value as HybridStackConfig['tlsFingerprint'],
                })
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 text-xs"
            >
              <option value="browser-a">Profile A</option>
              <option value="browser-b">Profile B</option>
              <option value="browser-c">Profile C</option>
              <option value="random">Random</option>
            </select>
          </div>

          <label className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-white/[0.06] text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
            <span>{t.settings.antiLeak}</span>
            <input
              type="checkbox"
              checked={routing.antiLeakDns}
              onChange={(e) =>
                onChangeRouting({ ...routing, antiLeakDns: e.target.checked })
              }
              className="w-4 h-4 accent-sky-600"
            />
          </label>
        </div>
      </div>

      {/* Advanced UI Customization + Keep-Alive Heartbeat & Backoff */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div
          data-testid="ui-customization-card"
          className="aamoza-card rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-50">
            <Sparkles className="w-4 h-4 text-sky-500" />
            <span>{t.settings.uiTitle}</span>
          </div>

          <label className="flex items-center justify-between gap-3 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
            <span>{t.settings.uiNeon}</span>
            <input
              type="checkbox"
              data-testid="toggle-neon-accent"
              checked={uiPrefs.neonAccent}
              onChange={(e) => onChangeUiPrefs({ ...uiPrefs, neonAccent: e.target.checked })}
              className="w-4 h-4 accent-sky-500"
            />
          </label>

          <label className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-white/[0.06] text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
            <span>{t.settings.uiGlass}</span>
            <input
              type="checkbox"
              data-testid="toggle-glass-blur"
              checked={uiPrefs.glassBlur}
              onChange={(e) => onChangeUiPrefs({ ...uiPrefs, glassBlur: e.target.checked })}
              className="w-4 h-4 accent-sky-500"
            />
          </label>

          <label className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-white/[0.06] text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
            <span>{t.settings.uiCompact}</span>
            <input
              type="checkbox"
              data-testid="toggle-compact-density"
              checked={uiPrefs.compactDensity}
              onChange={(e) => onChangeUiPrefs({ ...uiPrefs, compactDensity: e.target.checked })}
              className="w-4 h-4 accent-sky-500"
            />
          </label>
        </div>

        <div
          data-testid="keepalive-settings-card"
          className="aamoza-card rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-50">
              <Activity className="w-4 h-4 text-emerald-500" />
              <span>{t.settings.keepAliveTitle}</span>
            </div>
            <input
              type="checkbox"
              aria-label={t.settings.keepAliveEnabled}
              data-testid="toggle-keepalive"
              checked={keepAlive.enabled}
              onChange={(e) => onChangeKeepAlive({ ...keepAlive, enabled: e.target.checked })}
              className="w-4 h-4 accent-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-500 dark:text-slate-400 block">
                {t.settings.keepAliveInterval}
              </span>
              <input
                type="number"
                min={3}
                max={60}
                value={keepAlive.intervalSec}
                onChange={(e) =>
                  onChangeKeepAlive({
                    ...keepAlive,
                    intervalSec: Math.max(3, Math.min(60, Number(e.target.value) || 5)),
                  })
                }
                dir="ltr"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </label>

            <label className="space-y-1">
              <span className="text-slate-500 dark:text-slate-400 block">
                {t.settings.baseDelay}
              </span>
              <input
                type="number"
                min={1}
                max={15}
                value={keepAlive.baseDelaySec}
                onChange={(e) =>
                  onChangeKeepAlive({
                    ...keepAlive,
                    baseDelaySec: Math.max(1, Math.min(15, Number(e.target.value) || 2)),
                  })
                }
                dir="ltr"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </label>

            <label className="space-y-1">
              <span className="text-slate-500 dark:text-slate-400 block">
                {t.settings.backoffStrategy}
              </span>
              <select
                value={keepAlive.backoffStrategy}
                data-testid="keepalive-backoff-select"
                onChange={(e) =>
                  onChangeKeepAlive({
                    ...keepAlive,
                    backoffStrategy: e.target.value as BackoffStrategy,
                  })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950"
              >
                <option value="fixed">{t.settings.backoffFixed}</option>
                <option value="linear">{t.settings.backoffLinear}</option>
                <option value="exponential">{t.settings.backoffExponential}</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-500 dark:text-slate-400 block">
                {t.settings.maxRetries}
              </span>
              <input
                type="number"
                min={1}
                max={10}
                value={keepAlive.maxRetries}
                onChange={(e) =>
                  onChangeKeepAlive({
                    ...keepAlive,
                    maxRetries: Math.max(1, Math.min(10, Number(e.target.value) || 5)),
                  })
                }
                dir="ltr"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </label>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>{t.settings.backoffPreview}:</span>
            <span className="font-mono text-emerald-600 dark:text-emerald-400" dir="ltr">
              {formatBackoffSchedule(
                keepAlive.backoffStrategy,
                keepAlive.baseDelaySec,
                keepAlive.maxRetries
              ).join(' → ')}
            </span>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onExportBackup}
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
        >
          {t.settings.backupExport}
        </button>
        <button
          type="button"
          data-testid="diagnostic-export-button"
          onClick={() => {
            onExportDiagnostics();
            setDiagExported(true);
            setTimeout(() => setDiagExported(false), 2200);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-medium hover:bg-sky-500/20 transition-colors cursor-pointer"
        >
          {diagExported ? <Check className="w-3.5 h-3.5" /> : <FileDown className="w-3.5 h-3.5" />}
          <span>
            {diagExported ? t.settings.diagnosticExported : t.settings.diagnosticExport}
          </span>
          {diagnosticErrorCount > 0 && !diagExported && (
            <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20" dir="ltr">
              {diagnosticErrorCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onResetAll}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 text-xs font-medium hover:bg-rose-500/10 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{t.settings.resetAll}</span>
        </button>
      </div>

      {/* Compact Core Modules */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.02]">
          <div className="flex flex-wrap items-center gap-1.5">
            {AAMOZA_CORE_MODULES.map((mod) => (
              <button
                key={mod.id}
                type="button"
                onClick={() => setSelectedModId(mod.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-mono cursor-pointer ${
                  selectedModId === mod.id
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium'
                    : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10'
                }`}
              >
                {mod.filename.split('/').pop()}
              </button>
            ))}
          </div>

          <CopyDownloadButtons
            content={activeMod.code}
            filename={activeMod.filename.split('/').pop() || 'aamoza.go'}
            copyLabel={t.settings.copy}
            copiedLabel={t.settings.copied}
            downloadLabel={t.settings.download}
          />
        </div>
        <pre
          dir="ltr"
          className="p-4 text-[11px] leading-relaxed font-mono text-slate-800 dark:text-slate-200 bg-slate-50/40 dark:bg-slate-950 overflow-x-auto max-h-72"
        >
          {activeMod.code}
        </pre>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
        {t.settings.browserNote}
      </p>
    </div>
  );
}
