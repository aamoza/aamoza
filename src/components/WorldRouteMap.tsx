import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Globe2 } from 'lucide-react';
import {
  buildQuadraticRoutePath,
  computeRegionalLatencyStats,
  ORIGIN_COORDS,
  projectLonLat,
  SERVER_COORDS,
} from '../utils/geo';
import type { AppTranslations } from '../utils/i18n';
import type { AamozaProtocolId, Language, ProbeResult, ServerNode } from '../utils/types';

interface WorldRouteMapProps {
  t: AppTranslations;
  lang: Language;
  servers: ServerNode[];
  selectedServerId: string;
  selectedProtocol: AamozaProtocolId;
  serverResults: Record<string, ProbeResult>;
  onSelectServer: (id: string) => void;
}

// Simplified vector world landmass silhouettes projected in 1000x480 space (lon -180..180, lat 82..-60)
const LANDMASS_PATHS = [
  // North America
  'M 45 78 L 105 56 L 175 58 L 222 86 L 266 96 L 288 122 L 265 148 L 252 178 L 232 204 L 220 228 L 245 256 L 224 274 L 195 254 L 165 232 L 138 202 L 118 164 L 88 138 L 56 112 Z',
  // Greenland
  'M 340 24 L 408 20 L 434 48 L 418 78 L 382 88 L 348 72 L 332 48 Z',
  // South America
  'M 262 272 L 304 268 L 342 292 L 356 328 L 342 368 L 320 404 L 304 446 L 286 440 L 274 402 L 262 358 L 246 318 L 250 288 Z',
  // UK & Ireland
  'M 476 92 L 496 86 L 502 108 L 486 120 L 474 114 Z',
  // Europe + Scandinavia
  'M 484 148 L 504 128 L 520 98 L 542 66 L 578 58 L 598 78 L 596 108 L 584 128 L 572 148 L 552 158 L 530 162 L 504 166 L 488 162 Z',
  // Africa
  'M 472 176 L 516 170 L 562 174 L 594 196 L 616 232 L 604 272 L 588 318 L 564 366 L 538 378 L 520 356 L 506 316 L 484 274 L 456 244 L 454 204 Z',
  // Asia + Middle East + India + SE Asia
  'M 588 136 L 612 96 L 656 64 L 728 52 L 804 54 L 872 68 L 916 86 L 896 124 L 866 154 L 842 184 L 826 218 L 798 232 L 774 268 L 752 252 L 732 224 L 708 242 L 686 226 L 656 214 L 622 204 L 592 184 Z',
  // Japan
  'M 882 142 L 896 132 L 902 156 L 888 176 L 876 168 Z',
  // Indonesia / SE islands
  'M 762 278 L 802 276 L 834 288 L 818 302 L 774 294 Z',
  // Australia
  'M 792 334 L 838 320 L 882 334 L 904 368 L 892 404 L 856 418 L 814 406 L 786 382 Z',
];

function nodeFill(status?: ProbeResult['status']): string {
  if (status === 'healthy') return '#10b981';
  if (status === 'challenge') return '#f59e0b';
  if (status === 'blocked' || status === 'timeout' || status === 'error') return '#f43f5e';
  return '#64748b';
}

export function WorldRouteMap({
  t,
  lang,
  servers,
  selectedServerId,
  selectedProtocol,
  serverResults,
  onSelectServer,
}: WorldRouteMapProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const isFortress = selectedProtocol === 'fortress';
  const routeAccent = isFortress ? '#f59e0b' : '#0ea5e9';

  const originPt = useMemo(() => projectLonLat(ORIGIN_COORDS.lon, ORIGIN_COORDS.lat, 1000, 480), []);
  const nodes = useMemo(
    () =>
      servers.map((server) => {
        const coord = SERVER_COORDS[server.id] ?? { lon: 10, lat: 48 };
        return {
          server,
          pt: projectLonLat(coord.lon, coord.lat, 1000, 480),
          ping: serverResults[server.id],
        };
      }),
    [servers, serverResults]
  );

  const activeNode = nodes.find((n) => n.server.id === selectedServerId) ?? nodes[0];
  const hoveredNode = hoveredId ? nodes.find((n) => n.server.id === hoveredId) ?? null : null;
  const inspected = hoveredNode ?? activeNode;
  const routePath = useMemo(
    () => buildQuadraticRoutePath(originPt, activeNode.pt),
    [originPt, activeNode]
  );

  const regionalStats = useMemo(
    () =>
      computeRegionalLatencyStats(servers, serverResults).map((item) => ({
        ...item,
        label: t.servers.regions[item.region],
      })),
    [servers, serverResults, t.servers.regions]
  );
  const hasAnyRegionalData = regionalStats.some((r) => r.avgMs > 0);

  return (
    <div
      data-testid="world-route-map"
      className="aamoza-card rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] p-4 space-y-4 overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Globe2 className={`w-4 h-4 shrink-0 ${isFortress ? 'text-amber-500' : 'text-sky-500'}`} />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">
            {t.servers.mapTitle}
          </h2>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>{t.servers.healthy}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span>{t.servers.challenge}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            <span>{t.servers.error}</span>
          </span>
        </div>
      </div>

      {/* Interactive SVG World Map */}
      <div className="relative w-full rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-100/80 dark:bg-[#050A14] overflow-hidden">
        <svg
          viewBox="0 0 1000 480"
          className="w-full h-auto block select-none"
          role="img"
          aria-label={t.servers.mapTitle}
        >
          {/* Subtle latitude / longitude graticule */}
          {[120, 240, 360].map((y) => (
            <line
              key={`h-${y}`}
              x1="0"
              y1={y}
              x2="1000"
              y2={y}
              className="stroke-slate-300/60 dark:stroke-white/[0.05]"
              strokeDasharray="4 6"
            />
          ))}
          {[200, 400, 600, 800].map((x) => (
            <line
              key={`v-${x}`}
              x1={x}
              y1="0"
              x2={x}
              y2="480"
              className="stroke-slate-300/60 dark:stroke-white/[0.05]"
              strokeDasharray="4 6"
            />
          ))}

          {/* World continents */}
          <g className="fill-slate-300/85 dark:fill-slate-800/85 stroke-slate-400/50 dark:stroke-sky-400/15" strokeWidth="1">
            {LANDMASS_PATHS.map((d, idx) => (
              <path key={idx} d={d} />
            ))}
          </g>

          {/* Passive dashed links to other nodes */}
          {nodes
            .filter((n) => n.server.id !== activeNode.server.id)
            .map((n) => (
              <path
                key={`link-${n.server.id}`}
                d={buildQuadraticRoutePath(originPt, n.pt, 0.18)}
                fill="none"
                stroke={nodeFill(n.ping?.status)}
                strokeOpacity="0.16"
                strokeWidth="1"
              />
            ))}

          {/* Active VPN Route Arc (layered fast halo glow) */}
          <path
            d={routePath}
            fill="none"
            stroke={routeAccent}
            strokeWidth="9"
            strokeOpacity="0.14"
            strokeLinecap="round"
          />
          <path
            d={routePath}
            fill="none"
            stroke={routeAccent}
            strokeWidth="4.5"
            strokeOpacity="0.32"
            strokeLinecap="round"
          />
          <path
            d={routePath}
            fill="none"
            stroke={routeAccent}
            strokeWidth="2"
            strokeDasharray="6 6"
            className="animate-[dash_1.4s_linear_infinite]"
          />

          {/* Origin Marker */}
          <g transform={`translate(${originPt.x}, ${originPt.y})`}>
            <circle r="10" fill={routeAccent} opacity="0.2" />
            <circle r="4.5" fill="#f8fafc" stroke={routeAccent} strokeWidth="2.5" />
          </g>

          {/* Server Nodes */}
          {nodes.map(({ server, pt, ping }) => {
            const isSelected = server.id === selectedServerId;
            const isHovered = server.id === hoveredId;
            const color = nodeFill(ping?.status);
            return (
              <g
                key={server.id}
                transform={`translate(${pt.x}, ${pt.y})`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredId(server.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectServer(server.id)}
                role="button"
                tabIndex={0}
                aria-label={`${server.countryEn} ${server.cityEn}${ping?.rttMs != null ? ` ${ping.rttMs} ms` : ''}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectServer(server.id);
                  }
                }}
              >
                {(isSelected || isHovered) && (
                  <circle
                    r={isSelected ? 14 : 11}
                    fill={isSelected ? routeAccent : color}
                    opacity="0.24"
                  />
                )}
                {isSelected && (
                  <circle
                    r="10"
                    fill="none"
                    stroke={routeAccent}
                    strokeWidth="2"
                    opacity="0.9"
                  />
                )}
                <circle
                  r={isSelected ? 5.5 : 4.2}
                  fill={color}
                  stroke="#0f172a"
                  strokeWidth="1.5"
                />
              </g>
            );
          })}
        </svg>

        {/* Active / Hovered Route Pill Readout */}
        <div className="px-3 py-2 border-t border-slate-200/80 dark:border-white/[0.06] bg-white/80 dark:bg-slate-950/75 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-base leading-none" aria-hidden="true">
              {inspected.server.flag}
            </span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {lang === 'fa' ? inspected.server.countryFa : inspected.server.countryEn} ·{' '}
              {lang === 'fa' ? inspected.server.cityFa : inspected.server.cityEn}
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400" dir="ltr">
              {inspected.ping?.rttMs != null ? `${inspected.ping.rttMs} ms` : '—'}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {t.servers.mapClickHint}
          </span>
        </div>
      </div>

      {/* Regional Latency Distribution Bar Chart (Recharts) */}
      <div className="space-y-2">
        <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
          {t.servers.regionChartTitle}
        </div>
        {hasAnyRegionalData ? (
          <div className="h-36 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={regionalStats}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  unit="ms"
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={76}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                  formatter={(value) => [`${value} ms`, 'Avg RTT']}
                />
                <Bar dataKey="avgMs" radius={[0, 6, 6, 0]} maxBarSize={18} isAnimationActive={false}>
                  {regionalStats.map((entry) => (
                    <Cell
                      key={entry.region}
                      fill={
                        entry.avgMs === 0
                          ? '#475569'
                          : entry.avgMs <= 120
                          ? '#10b981'
                          : entry.avgMs <= 260
                          ? '#f59e0b'
                          : '#f43f5e'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/10 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.servers.regionChartEmpty}
          </div>
        )}
      </div>
    </div>
  );
}
