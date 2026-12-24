import type { ProbeResult, ServerNode, ServerRegion } from './types';

export interface GeoPoint {
  lon: number;
  lat: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
}

export interface RegionalLatencyStat {
  region: Exclude<ServerRegion, 'all'>;
  total: number;
  tested: number;
  healthy: number;
  avgMs: number;
  minMs: number;
}

export const ORIGIN_COORDS: GeoPoint = { lon: 51.39, lat: 35.69 };

export const SERVER_COORDS: Record<string, GeoPoint> = {
  'de-fra': { lon: 8.68, lat: 50.11 },
  'nl-ams': { lon: 4.9, lat: 52.37 },
  'fi-hel': { lon: 24.94, lat: 60.17 },
  'fr-par': { lon: 2.35, lat: 48.86 },
  'gb-lon': { lon: -0.12, lat: 51.51 },
  'se-sto': { lon: 18.07, lat: 59.33 },
  'ch-zrh': { lon: 8.54, lat: 47.37 },
  'at-vie': { lon: 16.37, lat: 48.21 },
  'pl-waw': { lon: 21.01, lat: 52.23 },
  'it-mil': { lon: 9.19, lat: 45.46 },
  'tr-ist': { lon: 28.98, lat: 41.01 },
  'ae-dxb': { lon: 55.27, lat: 25.2 },
  'us-ewr': { lon: -74.01, lat: 40.71 },
  'ca-yyz': { lon: -79.38, lat: 43.65 },
  'sg-sin': { lon: 103.82, lat: 1.35 },
  'jp-nrt': { lon: 139.69, lat: 35.69 },
};

export function projectLonLat(
  lon: number,
  lat: number,
  width = 1000,
  height = 480
): ProjectedPoint {
  const clampedLon = Math.max(-180, Math.min(180, lon));
  const clampedLat = Math.max(-60, Math.min(82, lat));
  const x = ((clampedLon + 180) / 360) * width;
  const y = ((82 - clampedLat) / 142) * height;
  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
  };
}

export function buildQuadraticRoutePath(
  from: ProjectedPoint,
  to: ProjectedPoint,
  liftFactor = 0.24
): string {
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const lift = Math.min(130, Math.max(22, dist * liftFactor));
  const cy = Math.max(12, my - lift);
  return `M ${from.x} ${from.y} Q ${mx.toFixed(1)} ${cy.toFixed(1)} ${to.x} ${to.y}`;
}

export function computeRegionalLatencyStats(
  servers: ServerNode[],
  serverResults: Record<string, ProbeResult>
): RegionalLatencyStat[] {
  const regions: Array<Exclude<ServerRegion, 'all'>> = [
    'europe',
    'middle-east',
    'americas',
    'asia',
  ];

  return regions.map((region) => {
    const nodes = servers.filter((s) => s.region === region);
    const testedResults = nodes
      .map((n) => serverResults[n.id])
      .filter((r): r is ProbeResult => Boolean(r));
    const validRtts = testedResults
      .map((r) => r.rttMs)
      .filter((ms): ms is number => ms != null && Number.isFinite(ms) && ms >= 0);
    const healthy = testedResults.filter(
      (r) => r.status === 'healthy' || r.status === 'challenge'
    ).length;

    const avgMs =
      validRtts.length > 0
        ? Math.round(validRtts.reduce((acc, v) => acc + v, 0) / validRtts.length)
        : 0;
    const minMs = validRtts.length > 0 ? Math.round(Math.min(...validRtts)) : 0;

    return {
      region,
      total: nodes.length,
      tested: testedResults.length,
      healthy,
      avgMs,
      minMs,
    };
  });
}
