import { ArrowDown, ArrowUp, Pause, Play, Radio, Trash2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatBytesPerSec } from '../utils/throughput';
import type { AppTranslations } from '../utils/i18n';
import type { ThroughputPoint } from '../utils/types';

interface ThroughputChartCardProps {
  t: AppTranslations;
  history: ThroughputPoint[];
  isActive: boolean;
  isPaused: boolean;
  onTogglePause: () => void;
  onClear: () => void;
}

export function ThroughputChartCard({
  t,
  history,
  isActive,
  isPaused,
  onTogglePause,
  onClear,
}: ThroughputChartCardProps) {
  const latest = history[history.length - 1] ?? null;
  const hasData = history.length > 0;

  return (
    <div className="w-full p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Radio
            className={`w-4 h-4 shrink-0 ${
              isActive && !isPaused ? 'text-emerald-500 animate-pulse' : 'text-sky-500'
            }`}
          />
          <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {t.throughput.title}
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isActive && (
            <button
              type="button"
              onClick={onTogglePause}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
              <span>{isPaused ? t.throughput.resume : t.throughput.pause}</span>
            </button>
          )}
          {hasData && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-slate-500 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>{t.throughput.clear}</span>
            </button>
          )}
        </div>
      </div>

      {/* Rx / Tx Live Summary */}
      <div className="grid grid-cols-2 gap-2">
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-white/[0.05]">
          <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
            <ArrowDown className="w-3 h-3 text-emerald-500 shrink-0" />
            <span className="truncate">{t.throughput.rx}</span>
          </div>
          <div className="mt-1 font-mono tabular-nums text-sm font-bold text-emerald-600 dark:text-emerald-400" dir="ltr">
            {latest ? formatBytesPerSec(latest.rxBytesPerSec) : '0 B/s'}
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-white/[0.05]">
          <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
            <ArrowUp className="w-3 h-3 text-sky-500 shrink-0" />
            <span className="truncate">{t.throughput.tx}</span>
          </div>
          <div className="mt-1 font-mono tabular-nums text-sm font-bold text-sky-600 dark:text-sky-400" dir="ltr">
            {latest ? formatBytesPerSec(latest.txBytesPerSec) : '0 B/s'}
          </div>
        </div>
      </div>

      {!hasData ? (
        <div className="h-36 rounded-xl border border-dashed border-slate-200 dark:border-white/[0.08] flex items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          {t.throughput.empty}
        </div>
      ) : (
        <div className="h-40 sm:h-44 w-full min-w-0" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="aamozaRxGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="aamozaTxGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
              <XAxis
                dataKey="time"
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
                minTickGap={22}
              />
              <YAxis
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
                width={54}
                tickFormatter={(v) => {
                  const n = Number(v);
                  if (n >= 1_048_576) return `${(n / 1_048_576).toFixed(1)}M`;
                  if (n >= 1024) return `${Math.round(n / 1024)}K`;
                  return `${n}`;
                }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0c1322',
                  borderColor: 'rgba(255,255,255,0.12)',
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: '#f8fafc',
                }}
                formatter={(value, name) => [
                  formatBytesPerSec(Number(value)),
                  name === 'rxBytesPerSec' ? 'Rx' : 'Tx',
                ]}
              />
              <Area
                type="monotone"
                dataKey="rxBytesPerSec"
                stroke="#10b981"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#aamozaRxGrad)"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="txBytesPerSec"
                stroke="#0ea5e9"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#aamozaTxGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {isActive && !isPaused && (
        <div className="text-[10px] text-slate-400 text-center">
          {t.throughput.liveHint}
        </div>
      )}
    </div>
  );
}
