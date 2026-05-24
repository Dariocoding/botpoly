import { z } from "zod";

/** Decisión genérica que devolverá Claude para CUALQUIER bot. */
export const DecisionSchema = z.object({
  action: z.enum(["BUY", "SELL", "HOLD"]),
  /** Para Polymarket: "YES" o "NO". Para BTC: "LONG" o "SHORT" (espejo de BUY/SELL). Opcional. */
  side: z.enum(["YES", "NO", "LONG", "SHORT"]).optional(),
  /** Precio límite sugerido en cents (0..1 para Polymarket) o USD (BTC). 0 = market. */
  limit_price: z.number().nonnegative(),
  /** Tamaño en USDC (cuota). El bot recortará al MAX_ORDER_USDC. */
  size_usdc: z.number().nonnegative(),
  /** Confianza 0..1. Si < MIN_CONFIDENCE el bot fuerza HOLD. */
  confidence: z.number().min(0).max(1),
  /** Razón corta (<=140 chars) para auditoría. */
  reason_short: z.string().max(280),
});

export type Decision = z.infer<typeof DecisionSchema>;

/** Resultado de un ciclo del bot (para logging/persistencia futura). */
export type CycleResult = {
  ts: number;
  decision: Decision;
  executed: boolean;
  reason_skip?: string;
  exchange_response?: unknown;
};
