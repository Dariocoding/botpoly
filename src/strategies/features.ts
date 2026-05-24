import type { MarketSnapshot } from "../exchanges/polymarket/market.js";
import type { PricePoint } from "../exchanges/polymarket/history.js";
import { recordSpread, spreadPercentile, spreadSampleCount } from "./spreadTracker.js";

export type MarketFeatures = {
  currentMid: number | null;
  currentSpread: number | null;
  historyPoints: number;
  /** Cambio % del midpoint en la ventana corta (ej. últimos 120 s). */
  momentumShortPct: number | null;
  /** Cambio % en toda la serie cargada (ej. 30 min). */
  momentum30mPct: number | null;
  /** Desviación estándar de precios en la serie (volatilidad absoluta). */
  volatility: number | null;
  /** Spread P10 observado en runtime (null si < 10 muestras). */
  spreadP10: number | null;
  spreadSamples: number;
  /** Serie compacta para Claude: últimos N puntos {t, p}. */
  historyCompact: Array<{ t: number; p: number }>;
};

export type FeatureOpts = {
  momentumWindowSec?: number;
  historyCompactMax?: number;
};

export function buildFeatures(
  history: PricePoint[],
  snap: MarketSnapshot,
  opts: FeatureOpts = {},
): MarketFeatures {
  const momentumWindowSec = opts.momentumWindowSec ?? 120;
  const historyCompactMax = opts.historyCompactMax ?? 60;

  const currentMid = snap.yes.midpoint;
  const currentSpread = snap.yes.spread;

  if (currentSpread != null) {
    recordSpread(snap.yes.tokenId, currentSpread);
  }

  const prices = history.map((h) => h.p);
  const nowSec = Math.floor(Date.now() / 1000);
  const cutoff = nowSec - momentumWindowSec;

  let momentumShortPct: number | null = null;
  const recent = history.filter((h) => h.t >= cutoff);
  if (recent.length >= 2 && currentMid != null) {
    const base = recent[0]!.p;
    if (base > 0) momentumShortPct = ((currentMid - base) / base) * 100;
  } else if (history.length >= 2 && currentMid != null) {
    const base = history[0]!.p;
    if (base > 0) momentumShortPct = ((currentMid - base) / base) * 100;
  }

  let momentum30mPct: number | null = null;
  if (history.length >= 2 && currentMid != null) {
    const base = history[0]!.p;
    if (base > 0) momentum30mPct = ((currentMid - base) / base) * 100;
  }

  const volatility = prices.length >= 3 ? stdDev(prices) : null;

  const historyCompact =
    history.length <= historyCompactMax
      ? history.map((h) => ({ t: h.t, p: round4(h.p) }))
      : downsample(history, historyCompactMax).map((h) => ({ t: h.t, p: round4(h.p) }));

  return {
    currentMid,
    currentSpread,
    historyPoints: history.length,
    momentumShortPct: momentumShortPct != null ? round2(momentumShortPct) : null,
    momentum30mPct: momentum30mPct != null ? round2(momentum30mPct) : null,
    volatility: volatility != null ? round4(volatility) : null,
    spreadP10: spreadPercentile(snap.yes.tokenId, 10),
    spreadSamples: spreadSampleCount(snap.yes.tokenId),
    historyCompact,
  };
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
  for (let i = 0; i < max; i++) {
    out.push(points[Math.round(i * step)]!);
  }
  return out;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
