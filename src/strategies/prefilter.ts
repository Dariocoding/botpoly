import type { MarketFeatures } from "./features.js";

export type PrefilterConfig = {
  enabled: boolean;
  /** Mínimo de puntos en histórico CLOB para evaluar. */
  minHistoryPoints: number;
  /** |momentumShortPct| >= este valor dispara setup (en %). */
  momentumPct: number;
  /** Percentil de spread: pasar si spread actual <= P10 histórico en runtime. */
  spreadPercentile: number;
  /** Volatilidad mínima (std dev absoluta); mercados planos se saltan. */
  minVolatility: number;
};

export type PrefilterResult =
  | { pass: true; triggers: string[] }
  | { pass: false; reason: string };

/**
 * Solo llama a Claude si hay un setup técnico operable.
 * Dispara si: momentum fuerte O spread en percentil bajo (libro apretado).
 * Bloquea si: poca historia, mercado plano (baja volatilidad).
 */
export function evaluatePrefilter(f: MarketFeatures, cfg: PrefilterConfig): PrefilterResult {
  if (!cfg.enabled) return { pass: true, triggers: ["prefilter_disabled"] };

  if (f.historyPoints < cfg.minHistoryPoints) {
    return {
      pass: false,
      reason: `histórico insuficiente (${f.historyPoints} < ${cfg.minHistoryPoints})`,
    };
  }

  if (f.currentMid == null) {
    return { pass: false, reason: "sin midpoint actual" };
  }

  if (f.volatility != null && f.volatility < cfg.minVolatility) {
    return {
      pass: false,
      reason: `mercado plano (vol=${f.volatility.toFixed(4)} < ${cfg.minVolatility})`,
    };
  }

  const triggers: string[] = [];

  if (f.momentumShortPct != null && Math.abs(f.momentumShortPct) >= cfg.momentumPct) {
    triggers.push(`momentum ${f.momentumShortPct}%`);
  }

  if (
    f.currentSpread != null &&
    f.spreadP10 != null &&
    f.currentSpread <= f.spreadP10 * 1.05
  ) {
    triggers.push(`spread_tight ${f.currentSpread.toFixed(3)} <= p${cfg.spreadPercentile}=${f.spreadP10.toFixed(3)}`);
  }

  if (triggers.length === 0) {
    return {
      pass: false,
      reason: `sin setup (mom=${f.momentumShortPct ?? "n/a"}%, spread=${f.currentSpread ?? "n/a"}, p10=${f.spreadP10 ?? "n/a"})`,
    };
  }

  return { pass: true, triggers };
}
