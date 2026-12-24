import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Power,
  QrCode,
  RefreshCw,
  Shield,
  Zap,
} from 'lucide-react';
import { assessConnectionHealth } from '../utils/diagnostics';
import { PROTOCOL_NAMES, type AppTranslations } from '../utils/i18n';
import { computePacketLossPercent } from '../utils/speedtest';
import type {
  AamozaProtocolId,
  ConnectionStatus,
  Language,
  LatencyPoint,
  NavTab,
  ProbeResult,
  ServerNode,
  SpeedTestResult,
  ThroughputPoint,
} from '../utils/types';
import { LatencyChartCard } from './LatencyChartCard';
import { QrShareModal } from './QrShareModal';
import { SpeedTestCard } from './SpeedTestCard';
import { ThroughputChartCard } from './ThroughputChartCard';

interface ConnectViewProps {
  t: AppTranslations;
  lang: Language;
  status: ConnectionStatus;
  connectedSince: number | null;
  selectedServer: ServerNode;
  selectedCdnHost: string;
  selectedPort: number;
  selectedProtocol: AamozaProtocolId;
  activePing: ProbeResult | null;
  isTestingPing: boolean;
  latencyHistory: LatencyPoint[];
  throughputHistory: ThroughputPoint[];
  isThroughputPaused: boolean;
  lastSpeedTest: SpeedTestResult | null;
  activeUri: string;
  onToggleConnect: () => void;
  onPingNow: () => void;
  onAutoBest: () => void;
  onSelectProtocol: (proto: AamozaProtocolId) => void;
  onNavigate: (tab: NavTab) => void;
  onSpeedTestResult: (res: SpeedTestResult) => void;
  onLatencySample: (point: LatencyPoint) => void;
  onClearLatency: () => void;
  onToggleThroughputPause: () => void;
  onClearThroughput: () => void;
}

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function ConnectView({
  t,
  lang,
  status,
  connectedSince,
  selectedServer,
  selectedCdnHost,
  selectedPort,
  selectedProtocol,
  activePing,
  isTestingPing,
  latencyHistory,
  throughputHistory,
  isThroughputPaused,
  lastSpeedTest,
  activeUri,
  onToggleConnect,
  onPingNow,
  onAutoBest,
  onSelectProtocol,
  onNavigate,
  onSpeedTestResult,
  onLatencySample,
  onClearLatency,
  onToggleThroughputPause,
  onClearThroughput,
}: ConnectViewProps) {
  const [elapsed, setElapsed] = useState(0);
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    if (status !== 'connected' || !connectedSince) {
      setElapsed(0);
      return;
    }
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - connectedSince) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [status, connectedSince]);

  const ChevronIcon = lang === 'fa' ? ChevronLeft : ChevronRight;
  const isConnected = status === 'connected';
  const isConnecting = status === 'connecting';
  const isFortress = selectedProtocol === 'fortress';

  const ringColor = isConnected
    ? isFortress
      ? 'border-amber-400/80 shadow-[0_0_55px_-10px_rgba(245,158,11,0.5)]'
      : 'border-emerald-400/70 shadow-[0_0_55px_-12px_rgba(16,185,129,0.55)]'
    : isConnecting
    ? 'border-sky-400/70 shadow-[0_0_55px_-12px_rgba(56,189,248,0.5)]'
    : status === 'error'
    ? 'border-rose-400/70 shadow-[0_0_45px_-12px_rgba(244,63,94,0.45)]'
    : 'border-slate-300 dark:border-white/[0.12] hover:border-sky-500/60';

  const iconColor = isConnected
    ? isFortress
      ? 'text-amber-500 dark:text-amber-400'
      : 'text-emerald-500 dark:text-emerald-400'
    : isConnecting
    ? 'text-sky-500 dark:text-sky-400'
    : status === 'error'
    ? 'text-rose-500 dark:text-rose-400'
    : 'text-slate-700 dark:text-slate-200';

  const protocols: AamozaProtocolId[] = ['cascade', 'edge', 'front', 'dns'];
  const lossPercent = computePacketLossPercent(latencyHistory);
  const latestRttMs =
    activePing?.rttMs != null
      ? activePing.rttMs
      : [...latencyHistory].reverse().find((p) => !p.failed && p.rttMs != null)?.rttMs ?? null;
  const health = assessConnectionHealth({
    isConnected,
    latestRttMs,
    lossPercent,
  });

  return (
    <div className="max-w-lg mx-auto py-4 sm:py-8 flex flex-col items-center gap-7">
      {/* Degraded Connection Warning Banner (Latency > 300ms or Packet Loss > 25%) */}
      {health.degraded && (
        <div
          role="alert"
          data-testid="health-warning-banner"
          className="w-full rounded-2xl border border-rose-500/45 bg-rose-500/10 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-800 dark:text-rose-200"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-1">
              <div className="text-xs sm:text-sm font-bold tracking-tight">
                {t.connect.warningTitle}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-rose-700/90 dark:text-rose-300/90">
                {health.highLatency && health.latestRttMs != null && (
                  <span>
                    {t.connect.warningHighLatency}:{' '}
                    <span className="font-mono font-semibold tabular-nums" dir="ltr">
                      {health.latestRttMs} ms
                    </span>
                  </span>
                )}
                {health.highPacketLoss && (
                  <span>
                    {t.connect.warningHighLoss}:{' '}
                    <span className="font-mono font-semibold tabular-nums" dir="ltr">
                      {health.lossPercent}%
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => (isFortress ? onAutoBest() : onSelectProtocol('fortress'))}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {isFortress ? <Zap className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
            <span>
              {isFortress ? t.connect.warningFindBest : t.connect.warningSwitchFortress}
            </span>
          </button>
        </div>
      )}

      {/* Status + Session Timer */}
      <div className="text-center space-y-1.5">
        <div
          className={`text-lg sm:text-xl font-bold tracking-tight ${
            isConnected
              ? 'text-emerald-600 dark:text-emerald-400'
              : status === 'error'
              ? 'text-rose-600 dark:text-rose-400'
              : isConnecting
              ? 'text-sky-600 dark:text-sky-400'
              : 'text-slate-900 dark:text-slate-50'
          }`}
        >
          {t.status[status]}
        </div>
        <div className="font-mono tabular-nums text-sm text-slate-500 dark:text-slate-400" dir="ltr">
          {isConnected ? formatDuration(elapsed) : activePing?.rttMs != null ? `${activePing.rttMs} ms` : '00:00:00'}
        </div>
      </div>

      {/* Main Power Button */}
      <button
        type="button"
        onClick={onToggleConnect}
        aria-label={isConnected ? t.connect.tapToDisconnect : t.connect.tapToConnect}
        data-testid="power-button"
        className={`relative w-44 h-44 sm:w-52 sm:h-52 rounded-full border-2 flex flex-col items-center justify-center gap-2.5 bg-white dark:bg-[#0C1322] transition-all duration-200 cursor-pointer active:scale-[0.97] ${ringColor}`}
      >
        <span
          className={`absolute inset-3 rounded-full border border-dashed ${
            isConnected
              ? 'border-emerald-500/35'
              : isConnecting
              ? 'border-sky-500/50 animate-[spin_6s_linear_infinite]'
              : 'border-slate-200 dark:border-white/[0.06]'
          }`}
          aria-hidden="true"
        />
        <Power className={`w-14 h-14 sm:w-16 sm:h-16 transition-colors ${iconColor}`} strokeWidth={1.7} />
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {isConnected ? t.connect.tapToDisconnect : t.connect.tapToConnect}
        </span>
      </button>

      {/* Active Country Server Card + Share QR button */}
      <div className="w-full flex items-stretch gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('servers')}
          className="flex-1 min-w-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.03] hover:border-sky-500/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-3xl leading-none shrink-0" aria-hidden="true">
              {selectedServer.flag}
            </span>
            <div className="text-start min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">
                {lang === 'fa' ? selectedServer.countryFa : selectedServer.countryEn} ·{' '}
                {lang === 'fa' ? selectedServer.cityFa : selectedServer.cityEn}
              </div>
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                {selectedCdnHost}:{selectedPort}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-xs font-mono tabular-nums font-medium ${
                activePing?.status === 'healthy'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : activePing?.status === 'challenge'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-400'
              }`}
              dir="ltr"
            >
              {activePing?.rttMs != null ? `${activePing.rttMs} ms` : '—'}
            </span>
            <ChevronIcon className="w-4 h-4 text-slate-400" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setQrOpen(true)}
          aria-label={t.qrModal.openBtn}
          title={t.qrModal.openBtn}
          data-testid="qr-share-button"
          className="px-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.03] hover:border-sky-500/50 hover:text-sky-600 dark:hover:text-sky-400 flex flex-col items-center justify-center gap-1 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer shrink-0"
        >
          <QrCode className="w-5 h-5" />
          <span className="text-[10px] font-medium whitespace-nowrap">QR</span>
        </button>
      </div>

      {/* Protocol Quick Selector + Dedicated Standalone Fortress Mode */}
      <div className="w-full space-y-2.5">
        <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-2">
          {protocols.map((proto) => {
            const active = selectedProtocol === proto;
            return (
              <button
                key={proto}
                type="button"
                onClick={() => onSelectProtocol(proto)}
                className={`px-3 py-2.5 rounded-xl border text-center transition-colors cursor-pointer ${
                  active
                    ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20'
                }`}
              >
                <div className="text-xs font-semibold whitespace-nowrap">
                  {PROTOCOL_NAMES[proto].fa.replace('Aamoza ', '')}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {lang === 'fa' ? PROTOCOL_NAMES[proto].shortFa : PROTOCOL_NAMES[proto].shortEn}
                </div>
              </button>
            );
          })}
        </div>

        {/* Dedicated Standalone Extreme-Stability Protocol */}
        <button
          type="button"
          onClick={() => onSelectProtocol('fortress')}
          data-testid="fortress-protocol-button"
          className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border transition-all cursor-pointer ${
            isFortress
              ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300 shadow-[0_0_24px_-8px_rgba(245,158,11,0.45)]'
              : 'border-amber-500/30 bg-white dark:bg-white/[0.02] text-slate-800 dark:text-slate-200 hover:border-amber-500/60'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Shield className={`w-4 h-4 shrink-0 ${isFortress ? 'text-amber-500' : 'text-amber-500/80'}`} />
            <div className="text-start min-w-0">
              <div className="text-xs font-bold tracking-tight">
                {PROTOCOL_NAMES.fortress.fa}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {lang === 'fa'
                  ? 'حالت مستقل مخصوص سخت‌ترین شرایط · سرعت پایین‌تر، پایداری فوق‌العاده'
                  : 'Standalone extreme-conditions survival mode · lower speed, maximum stability'}
              </div>
            </div>
          </div>
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
              isFortress
                ? 'bg-amber-500 text-slate-950'
                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
            }`}
          >
            {lang === 'fa' ? (isFortress ? 'فعال' : 'انتخاب') : isFortress ? 'Active' : 'Use'}
          </span>
        </button>
      </div>

      {/* Quick Action Bar: Ping + Auto Best Server/CDN */}
      <div className="w-full grid grid-cols-2 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onPingNow}
          disabled={isTestingPing}
          className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-medium text-slate-800 dark:text-slate-100 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 shrink-0 ${isTestingPing ? 'animate-spin' : ''}`} />
          <span className="truncate">{t.connect.pingNow}</span>
        </button>

        <button
          type="button"
          onClick={onAutoBest}
          disabled={isTestingPing}
          className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium disabled:opacity-60 transition-colors cursor-pointer"
        >
          <Zap className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.connect.autoBest}</span>
        </button>
      </div>

      {/* Real Speed Test (Download / Upload / Latency / Jitter) */}
      <SpeedTestCard
        t={t}
        lastResult={lastSpeedTest}
        onResult={onSpeedTestResult}
        onLatencySample={onLatencySample}
      />

      {/* Live Rx / Tx Throughput Monitor (Recharts) */}
      <ThroughputChartCard
        t={t}
        history={throughputHistory}
        isActive={isConnected}
        isPaused={isThroughputPaused}
        onTogglePause={onToggleThroughputPause}
        onClear={onClearThroughput}
      />

      {/* Live Ping Stability Graph (Recharts) */}
      <LatencyChartCard
        t={t}
        history={latencyHistory}
        isLive={isConnected}
        isFortress={isFortress}
        onClear={onClearLatency}
      />

      <QrShareModal
        open={qrOpen}
        t={t}
        uri={activeUri}
        label={`${selectedServer.flag} ${lang === 'fa' ? selectedServer.countryFa : selectedServer.countryEn} · ${selectedCdnHost}:${selectedPort}`}
        onClose={() => setQrOpen(false)}
      />
    </div>
  );
}
