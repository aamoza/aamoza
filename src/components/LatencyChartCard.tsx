import { Activity, Trash2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { computeLatencyStats, computePacketLossPercent } from '../utils/speedtest';
import type { AppTranslations } from '../utils/i18n';
import type { LatencyPoint } from '../utils/types';

interface LatencyChartCardProps {
  t: AppTranslations;
  history: LatencyPoint[];
  isLive: boolean;
  isFortress?: boolean;
  onClear: () => void;
}

export function LatencyChartCard({
  t,
  history,
  isLive,
  isFortress = false,
  onClear,
}: LatencyChartCardProps) {
  const numericRtts = history
    .filter((p) => !p.failed && typeof p.rttMs === 'number')
    .map((p) => p.rttMs as number);
  const stats = computeLatencyStats(numericRtts);
  const lossPercent = computePacketLossPercent(history);
  const hasData = history.length > 0;

  const lossColor =
    lossPercent === 0
      ? 'text-emerald-600 dark:text-emerald-400'
      : lossPercent <= 15
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-rose-600 dark:text-rose-400';

  const chartData = history.map((p) => ({
    ...p,
    rttMs: p.failed ? null : p.rttMs,
  }));

  return (
    <div className="w-full p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Activity
            className={`w-4 h-4 shrink-0 ${
              isLive ? (isFortress ? 'text-amber-500' : 'text-emerald-500') : 'text-sky-500'
            }`}
          />
          <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {t.latencyChart.title}
          </h2>
          {isLive && (
            <span
              className={`w-2 h-2 rounded-full animate-pulse shrink-0 ${
                isFortress ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              title={isFortress ? t.latencyChart.fortressHint : t.latencyChart.liveHint}
            />
          )}
        </div>

        {hasData && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-slate-500 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>{t.latencyChart.clear}</span>
          </button>
        )}
      </div>

      {hasData && (
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center">
          {[
            { label: t.latencyChart.avg, value: `${stats.avgMs} ms`, accent: 'text-sky-600 dark:text-sky-400' },
            { label: t.latencyChart.min, value: `${stats.minMs} ms`, accent: 'text-emerald-600 dark:text-emerald-400' },
            { label: t.latencyChart.max, value: `${stats.maxMs} ms`, accent: 'text-amber-600 dark:text-amber-400' },
            { label: t.latencyChart.jitter, value: `${stats.jitterMs} ms`, accent: 'text-slate-700 dark:text-slate-200' },
            { label: t.latencyChart.loss, value: `${lossPercent}%`, accent: lossColor, testId: 'packet-loss-indicator' },
          ].map((stat) => (
            <div
              key={stat.label}
              data-testid={stat.testId}
              className="py-1.5 px-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-white/[0.05]"
            >
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{stat.label}</div>
              <div className={`text-xs font-mono tabular-nums font-semibold ${stat.accent}`} dir="ltr">
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {!hasData ? (
        <div className="h-36 rounded-xl border border-dashed border-slate-200 dark:border-white/[0.08] flex items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          {t.latencyChart.empty}
        </div>
      ) : (
        <div className="h-40 sm:h-44 w-full min-w-0" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="aamozaRttGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={isFortress ? '#f59e0b' : '#0ea5e9'} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={isFortress ? '#f59e0b' : '#0ea5e9'} stopOpacity={0.02} />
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
                width={42}
                domain={[0, 'auto']}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0c1322',
                  borderColor: 'rgba(255,255,255,0.12)',
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: '#f8fafc',
                }}
                formatter={(value) => [value != null ? `${String(value)} ms` : 'LOST', 'RTT']}
              />
              {stats.avgMs > 0 && (
                <ReferenceLine
                  y={stats.avgMs}
                  stroke={isFortress ? '#fbbf24' : '#38bdf8'}
                  strokeDasharray="4 4"
                  strokeOpacity={0.65}
                />
              )}
              <Area
                type="monotone"
                dataKey="rttMs"
                stroke={isFortress ? '#f59e0b' : '#0ea5e9'}
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#aamozaRttGrad)"
                connectNulls={false}
                isAnimationActive={false}
                activeDot={{ r: 4, fill: isFortress ? '#fbbf24' : '#38bdf8', stroke: '#0c1322', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {isLive && (
        <div className="text-[10px] text-slate-400 text-center">
          {isFortress ? t.latencyChart.fortressHint : t.latencyChart.liveHint}
        </div>
      )}
    </div>
  );
}
