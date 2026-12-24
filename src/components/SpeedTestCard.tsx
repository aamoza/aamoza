import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Gauge, Play, Square } from 'lucide-react';
import { computeLatencyStats, computeMbps, formatTimeLabel } from '../utils/speedtest';
import type { AppTranslations } from '../utils/i18n';
import type { LatencyPoint, SpeedTestPhase, SpeedTestResult } from '../utils/types';

interface SpeedTestCardProps {
  t: AppTranslations;
  lastResult: SpeedTestResult | null;
  onResult: (res: SpeedTestResult) => void;
  onLatencySample: (point: LatencyPoint) => void;
}

const DOWNLOAD_BYTES = 2 * 1024 * 1024; // 2 MB real stream
const UPLOAD_BYTES = 1 * 1024 * 1024;   // 1 MB real stream

export function SpeedTestCard({
  t,
  lastResult,
  onResult,
  onLatencySample,
}: SpeedTestCardProps) {
  const [phase, setPhase] = useState<SpeedTestPhase>('idle');
  const [liveDown, setLiveDown] = useState<number | null>(lastResult?.downloadMbps ?? null);
  const [liveUp, setLiveUp] = useState<number | null>(lastResult?.uploadMbps ?? null);
  const [liveLatency, setLiveLatency] = useState<number | null>(lastResult?.latencyMs ?? null);
  const [liveJitter, setLiveJitter] = useState<number | null>(lastResult?.jitterMs ?? null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const isRunning = phase === 'ping' || phase === 'download' || phase === 'upload';

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase('idle');
  };

  const handleRunSpeedTest = async () => {
    if (isRunning) {
      handleCancel();
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setLiveDown(null);
    setLiveUp(null);
    setLiveLatency(null);
    setLiveJitter(null);

    try {
      // 1. Ping & Jitter sampling (5 real requests)
      setPhase('ping');
      const samples: number[] = [];
      for (let i = 0; i < 5; i++) {
        const start = performance.now();
        const res = await fetch(`/api/speedtest/ping?i=${i}&t=${Date.now()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Ping failed');
        await res.json();
        const rtt = Math.max(1, Math.round(performance.now() - start));
        samples.push(rtt);
        const partial = computeLatencyStats(samples);
        setLiveLatency(partial.avgMs);
        setLiveJitter(partial.jitterMs);
        onLatencySample({
          id: `st-${Date.now()}-${i}`,
          time: formatTimeLabel(),
          rttMs: rtt,
          source: 'speedtest',
        });
      }
      const pingStats = computeLatencyStats(samples);

      // 2. Streaming download test (2 MB)
      setPhase('download');
      const dlStart = performance.now();
      const dlRes = await fetch(`/api/speedtest/download?bytes=${DOWNLOAD_BYTES}&t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!dlRes.ok) throw new Error('Download test failed');

      let downloadedBytes = 0;
      if (dlRes.body) {
        const reader = dlRes.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          downloadedBytes += value?.byteLength ?? 0;
          const elapsed = performance.now() - dlStart;
          if (elapsed > 30) {
            setLiveDown(computeMbps(downloadedBytes, elapsed));
          }
        }
      } else {
        const buf = await dlRes.arrayBuffer();
        downloadedBytes = buf.byteLength;
      }
      const dlDuration = Math.max(1, performance.now() - dlStart);
      const downloadMbps = computeMbps(downloadedBytes, dlDuration);
      setLiveDown(downloadMbps);

      // 3. Upload bandwidth test (1 MB)
      setPhase('upload');
      const payload = new Uint8Array(UPLOAD_BYTES);
      for (let i = 0; i < payload.length; i += 4096) {
        payload[i] = (i / 4096) & 0xff;
      }
      const ulStart = performance.now();
      const ulRes = await fetch('/api/speedtest/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: payload,
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!ulRes.ok) throw new Error('Upload test failed');
      const ulJson = (await ulRes.json()) as {
        receivedBytes?: number;
        durationMs?: number;
        mbps?: number;
      };
      const ulClientElapsed = Math.max(1, performance.now() - ulStart);
      const uploadMbps = computeMbps(ulJson.receivedBytes ?? UPLOAD_BYTES, ulClientElapsed);
      setLiveUp(uploadMbps);

      const finalResult: SpeedTestResult = {
        downloadMbps,
        uploadMbps,
        latencyMs: pingStats.avgMs,
        jitterMs: pingStats.jitterMs,
        testedAt: new Date().toISOString(),
        bytesDownloaded: downloadedBytes,
        bytesUploaded: ulJson.receivedBytes ?? UPLOAD_BYTES,
      };
      onResult(finalResult);
      setPhase('done');
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('Speed test error:', err);
      setPhase('error');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  const phaseText =
    phase === 'ping'
      ? t.speedtest.phasePing
      : phase === 'download'
      ? t.speedtest.phaseDownload
      : phase === 'upload'
      ? t.speedtest.phaseUpload
      : phase === 'done'
      ? t.speedtest.phaseDone
      : phase === 'error'
      ? t.speedtest.phaseError
      : t.speedtest.phaseIdle;

  const progressWidth =
    phase === 'ping'
      ? '28%'
      : phase === 'download'
      ? '66%'
      : phase === 'upload'
      ? '90%'
      : phase === 'done'
      ? '100%'
      : '0%';

  return (
    <div className="w-full p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.025] space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Gauge className="w-4 h-4 text-sky-500 shrink-0" />
          <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {t.speedtest.title}
          </h2>
        </div>

        <button
          type="button"
          onClick={handleRunSpeedTest}
          data-testid="speedtest-button"
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer shrink-0 ${
            isRunning
              ? 'border border-rose-400/50 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
              : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90'
          }`}
        >
          {isRunning ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
          <span>{isRunning ? t.speedtest.cancel : t.speedtest.run}</span>
        </button>
      </div>

      {/* Metrics grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-white/[0.05]">
          <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
            <ArrowDown className="w-3 h-3 text-emerald-500" />
            <span>{t.speedtest.download}</span>
          </div>
          <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-50" dir="ltr">
            {liveDown != null ? `${liveDown}` : '—'}
            <span className="text-[10px] font-normal text-slate-400 ms-1">Mbps</span>
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-white/[0.05]">
          <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
            <ArrowUp className="w-3 h-3 text-sky-500" />
            <span>{t.speedtest.upload}</span>
          </div>
          <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-50" dir="ltr">
            {liveUp != null ? `${liveUp}` : '—'}
            <span className="text-[10px] font-normal text-slate-400 ms-1">Mbps</span>
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-white/[0.05]">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">{t.speedtest.latency}</div>
          <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-50" dir="ltr">
            {liveLatency != null ? `${liveLatency}` : '—'}
            <span className="text-[10px] font-normal text-slate-400 ms-1">ms</span>
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-white/[0.05]">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">{t.speedtest.jitter}</div>
          <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-50" dir="ltr">
            {liveJitter != null ? `${liveJitter}` : '—'}
            <span className="text-[10px] font-normal text-slate-400 ms-1">ms</span>
          </div>
        </div>
      </div>

      {/* Progress / status line */}
      <div className="space-y-1.5">
        <div className="w-full h-1 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              phase === 'error'
                ? 'bg-rose-500'
                : phase === 'done'
                ? 'bg-emerald-500'
                : 'bg-sky-500'
            }`}
            style={{ width: progressWidth }}
          />
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          {phaseText}
        </div>
      </div>
    </div>
  );
}
