import type { MarketFeatures } from "../strategies/features.js";

export type RuleSignal = {
  action: "BUY" | "SELL" | "HOLD";
  side: "YES";
  /** Precio límite 0..1; 0 = market simulado al ask/bid. */
  limitPrice: number;
  confidence: number;
  reason: string;
};

/**
 * Señal rule-based para backtest (sin coste de API Claude).
 * Sigue momentum corto: compra YES si sube, vende/cierra si momentum invierte.
 */
export function ruleBasedSignal(
  f: MarketFeatures,
  opts: { minConfidence?: number; momentumPct?: number } = {},
): RuleSignal {
  const minConfidence = opts.minConfidence ?? 0.65;
  const momentumPct = opts.momentumPct ?? 2.5;
  const mom = f.momentumShortPct;
  if (mom == null || f.currentMid == null) {
    return hold("sin momentum");
  }

  const confidence = Math.min(0.95, 0.5 + Math.abs(mom) / 10);
  if (confidence < minConfidence) {
    return hold(`confianza ${confidence.toFixed(2)}`);
  }

  if (mom >= momentumPct) {
    return {
      action: "BUY",
      side: "YES",
      limitPrice: 0,
      confidence,
      reason: `momentum +${mom}%`,
    };
  }
  if (mom <= -momentumPct) {
    return {
      action: "SELL",
      side: "YES",
      limitPrice: 0,
      confidence,
      reason: `momentum ${mom}%`,
    };
  }

  return hold(`mom débil ${mom}%`);
}

function hold(reason: string): RuleSignal {
  return { action: "HOLD", side: "YES", limitPrice: 0, confidence: 0, reason };
}
