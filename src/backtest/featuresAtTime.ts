import type { PricePoint } from "../exchanges/polymarket/history.js";
import type { MarketFeatures } from "../strategies/features.js";

export type PointFeatureOpts = {
  momentumWindowSec: number;
  lookbackMinutes: number;
  atTs: number;
  /** Spreads observados hasta este instante (para P10 en backtest). */
  spreadHistory: number[];
  assumedSpread: number;
  historyCompactMax?: number;
};

/**
 * Features en un instante `atTs` usando SOLO datos anteriores (sin lookahead).
 */
export function buildFeaturesAtTime(
  allPoints: PricePoint[],
  pointIndex: number,
  opts: PointFeatureOpts,
): MarketFeatures | null {
  const current = allPoints[pointIndex];
  if (!current) return null;

  const lookbackSec = opts.lookbackMinutes * 60;
  const windowStart = opts.atTs - lookbackSec;
  const history = allPoints
    .slice(0, pointIndex + 1)
    .filter((p) => p.t >= windowStart && p.t <= opts.atTs);

  if (history.length < 2) return null;

  const currentMid = current.p;
  const currentSpread = opts.assumedSpread;

  const momentumWindowSec = opts.momentumWindowSec;
  const cutoff = opts.atTs - momentumWindowSec;
  const recent = history.filter((h) => h.t >= cutoff);

  let momentumShortPct: number | null = null;
  if (recent.length >= 2) {
    const base = recent[0]!.p;
    if (base > 0) momentumShortPct = ((currentMid - base) / base) * 100;
  } else {
    const base = history[0]!.p;
    if (base > 0) momentumShortPct = ((currentMid - base) / base) * 100;
  }

  let momentum30mPct: number | null = null;
  const base30 = history[0]!.p;
  if (base30 > 0) momentum30mPct = ((currentMid - base30) / base30) * 100;

  const prices = history.map((h) => h.p);
  const volatility = prices.length >= 3 ? stdDev(prices) : null;

  const spreadP10 = percentile(opts.spreadHistory, 10);
  const maxCompact = opts.historyCompactMax ?? 60;
  const historyCompact =
    history.length <= maxCompact
      ? history.map((h) => ({ t: h.t, p: round4(h.p) }))
      : downsample(history, maxCompact).map((h) => ({ t: h.t, p: round4(h.p) }));

  return {
    currentMid,
    currentSpread,
    historyPoints: history.length,
    momentumShortPct: momentumShortPct != null ? round2(momentumShortPct) : null,
    momentum30mPct: momentum30mPct != null ? round2(momentum30mPct) : null,
    volatility: volatility != null ? round4(volatility) : null,
    spreadP10,
    spreadSamples: opts.spreadHistory.length,
    historyCompact,
  };
}

function percentile(values: number[], pctl: number): number | null {
  if (values.length < 10) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.floor((pctl / 100) * (sorted.length - 1));
  return sorted[idx] ?? null;
}

function stdDev(values: number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function downsample(points: PricePoint[], max: number): PricePoint[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  const out: PricePoint[] = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]!);
  return out;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
