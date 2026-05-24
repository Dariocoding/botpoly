import { OrderType, Side, type ClobClient } from "@polymarket/clob-client-v2";
import { getEnv } from "../../config/env.js";
import { logger } from "../../core/logger.js";
import type { Decision } from "../../core/types.js";

const env = getEnv();
const log = logger.child({ mod: "poly.exec" });

export type ExecResult =
  | { kind: "dry_run"; payload: unknown }
  | { kind: "executed"; response: unknown }
  | { kind: "skipped"; reason: string };

/**
 * Convierte una Decision genérica en una orden de Polymarket y la ejecuta.
 * - action HOLD          -> skipped
 * - side YES/NO -> elige tokenId; LONG/SHORT no aplica aquí
 * - limit_price > 0      -> orden GTC limit
 * - limit_price == 0     -> orden FOK market (sweep liquidez)
 */
export async function executeDecision(
  client: ClobClient,
  yesTokenId: string,
  noTokenId: string,
  decision: Decision,
): Promise<ExecResult> {
  if (decision.action === "HOLD") {
    return { kind: "skipped", reason: "HOLD" };
  }

  const tokenId = decision.side === "NO" ? noTokenId : yesTokenId;
  const side = decision.action === "BUY" ? Side.BUY : Side.SELL;
  const tickSize = env.POLY_TICK_SIZE;

  if (decision.size_usdc <= 0) {
    return { kind: "skipped", reason: "size_usdc=0" };
  }

  if (decision.limit_price > 0) {
    const order = {
      tokenID: tokenId,
      price: clampPrice(decision.limit_price),
      side,
      size: roundShares(decision.size_usdc / clampPrice(decision.limit_price)),
    };
    if (env.DRY_RUN) {
      log.info({ order, type: "GTC" }, "DRY_RUN limit order");
      return { kind: "dry_run", payload: { order, type: "GTC" } };
    }
    const resp = await client.createAndPostOrder(order, { tickSize }, OrderType.GTC);
    return { kind: "executed", response: resp };
  }

  const marketOrder = {
    tokenID: tokenId,
    amount: decision.size_usdc,
    side,
    orderType: OrderType.FOK as OrderType.FOK,
  };
  if (env.DRY_RUN) {
    log.info({ marketOrder }, "DRY_RUN market order (FOK)");
    return { kind: "dry_run", payload: marketOrder };
  }
  const resp = await client.createAndPostMarketOrder(marketOrder, { tickSize }, OrderType.FOK);
  return { kind: "executed", response: resp };
}

function clampPrice(p: number): number {
  if (p <= 0.01) return 0.01;
  if (p >= 0.99) return 0.99;
  return Math.round(p * 100) / 100;
}

function roundShares(n: number): number {
  return Math.max(1, Math.floor(n));
}
