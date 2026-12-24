import { useState } from 'react';
import { Check, RefreshCw, Search, Star } from 'lucide-react';
import type { AppTranslations } from '../utils/i18n';
import type { AamozaProtocolId, Language, ProbeResult, ServerNode, ServerRegion } from '../utils/types';
import { WorldRouteMap } from './WorldRouteMap';

interface ServersViewProps {
  t: AppTranslations;
  lang: Language;
  servers: ServerNode[];
  selectedServerId: string;
  selectedProtocol: AamozaProtocolId;
  favorites: string[];
  serverResults: Record<string, ProbeResult>;
  isPinging: boolean;
  onPingAll: () => void;
  onSelectServer: (id: string) => void;
  onToggleFavorite: (id: string) => void;
}

export function ServersView({
  t,
  lang,
  servers,
  selectedServerId,
  selectedProtocol,
  favorites,
  serverResults,
  isPinging,
  onPingAll,
  onSelectServer,
  onToggleFavorite,
}: ServersViewProps) {
  const [region, setRegion] = useState<ServerRegion>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = servers
    .filter((s) => (region === 'all' ? true : s.region === region))
    .filter((s) => (onlyFavorites ? favorites.includes(s.id) : true))
    .filter((s) => {
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      return (
        s.countryFa.includes(q) ||
        s.countryEn.toLowerCase().includes(q) ||
        s.cityFa.includes(q) ||
        s.cityEn.toLowerCase().includes(q) ||
        s.countryCode.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const ra = serverResults[a.id];
      const rb = serverResults[b.id];
      const wa = ra?.status === 'healthy' ? 0 : ra?.status === 'challenge' ? 1 : ra ? 2 : 3;
      const wb = rb?.status === 'healthy' ? 0 : rb?.status === 'challenge' ? 1 : rb ? 2 : 3;
      if (wa !== wb) return wa - wb;
      const pa = ra?.rttMs ?? 99999;
      const pb = rb?.rttMs ?? 99999;
      return pa - pb;
    });

  const regions: ServerRegion[] = ['all', 'europe', 'middle-east', 'americas', 'asia'];

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
          {t.servers.title}
        </h1>
        <button
          type="button"
          onClick={onPingAll}
          disabled={isPinging}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isPinging ? 'animate-spin' : ''}`} />
          <span>{isPinging ? t.servers.pinging : t.servers.pingAll}</span>
        </button>
      </div>

      {/* Interactive World Route Map & Regional Latency Distribution */}
      <WorldRouteMap
        t={t}
        lang={lang}
        servers={servers}
        selectedServerId={selectedServerId}
        selectedProtocol={selectedProtocol}
        serverResults={serverResults}
        onSelectServer={onSelectServer}
      />

      {/* Search + Region filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.servers.searchPlaceholder}
            className="w-full ps-10 pe-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {regions.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setRegion(r);
                setOnlyFavorites(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                !onlyFavorites && region === r
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
              }`}
            >
              {t.servers.regions[r]}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOnlyFavorites((v) => !v)}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              onlyFavorites
                ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
            }`}
          >
            <Star className="w-3 h-3" />
            <span>{t.servers.favorites}</span>
          </button>
        </div>
      </div>

      {/* Country servers grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {filtered.map((server) => {
          const isSelected = server.id === selectedServerId;
          const isFav = favorites.includes(server.id);
          const ping = serverResults[server.id];
          const statusLabel = ping ? t.servers[ping.status] : t.servers.untested;

          return (
            <div
              key={server.id}
              className={`flex items-center justify-between gap-3 p-4 rounded-2xl border transition-colors ${
                isSelected
                  ? 'border-sky-500 bg-sky-500/[0.08]'
                  : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectServer(server.id)}
                className="flex items-center gap-3 min-w-0 flex-1 text-start cursor-pointer"
              >
                <span className="text-2xl leading-none shrink-0" aria-hidden="true">
                  {server.flag}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">
                    {lang === 'fa' ? server.countryFa : server.countryEn}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {lang === 'fa' ? server.cityFa : server.cityEn} ·{' '}
                    <span className="font-mono" dir="ltr">
                      {server.port}
                    </span>
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-end">
                  <div
                    className={`text-xs font-mono tabular-nums font-semibold ${
                      ping?.status === 'healthy'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : ping?.status === 'challenge'
                        ? 'text-amber-600 dark:text-amber-400'
                        : ping
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-400'
                    }`}
                    dir="ltr"
                  >
                    {ping?.rttMs != null ? `${ping.rttMs} ms` : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    {statusLabel}
                  </div>
                </div>

                <button
                  type="button"
                  aria-label={`Favorite ${server.countryEn}`}
                  onClick={() => onToggleFavorite(server.id)}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    isFav
                      ? 'text-amber-500'
                      : 'text-slate-400 hover:text-amber-500'
                  }`}
                >
                  <Star className={`w-4 h-4 ${isFav ? 'fill-amber-500' : ''}`} />
                </button>

                <button
                  type="button"
                  aria-label={`${t.servers.select} ${server.countryEn}`}
                  onClick={() => onSelectServer(server.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-sky-600 text-white'
                      : 'border border-slate-300 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {isSelected ? <Check className="w-3.5 h-3.5" /> : t.servers.select}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
