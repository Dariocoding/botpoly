import { getEnv } from "../config/env.js";
import type { Decision } from "./types.js";

export type RiskCheck = { ok: true } | { ok: false; reason: string };

const env = getEnv();

/** Estado de riesgo mantenido en memoria. Para producción, persiste a disco/DB. */
class RiskBook {
  private dailyPnL = 0;
  private dayKey = todayKey();

  recordPnL(delta: number): void {
    this.rolloverIfNeeded();
    this.dailyPnL += delta;
  }

  exceededDailyLoss(): boolean {
    this.rolloverIfNeeded();
    return -this.dailyPnL >= env.MAX_DAILY_LOSS_USDC;
  }

  snapshot() {
    this.rolloverIfNeeded();
    return { day: this.dayKey, dailyPnL: this.dailyPnL };
  }

  private rolloverIfNeeded() {
    const k = todayKey();
    if (k !== this.dayKey) {
      this.dayKey = k;
      this.dailyPnL = 0;
    }
  }
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export const riskBook = new RiskBook();

/**
 * Comprueba reglas duras antes de ejecutar. Devuelve una decisión recortada/validada
 * o un motivo para descartar.
 */
export function applyRisk(decision: Decision): { decision: Decision; check: RiskCheck } {
  if (decision.action === "HOLD") {
    return { decision, check: { ok: true } };
  }
  if (decision.confidence < env.MIN_CONFIDENCE) {
    return {
      decision: { ...decision, action: "HOLD" },
      check: { ok: false, reason: `confianza ${decision.confidence} < ${env.MIN_CONFIDENCE}` },
    };
  }
  if (riskBook.exceededDailyLoss()) {
    return {
      decision: { ...decision, action: "HOLD" },
      check: { ok: false, reason: `pérdida diaria máxima alcanzada` },
    };
  }
  const cappedSize = Math.min(decision.size_usdc, env.MAX_ORDER_USDC);
  return {
    decision: { ...decision, size_usdc: cappedSize },
    check: { ok: true },
  };
}
