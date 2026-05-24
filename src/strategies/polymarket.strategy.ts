import { getEnv } from "../config/env.js";
import { logger } from "../core/logger.js";
import { applyRisk } from "../core/risk.js";
import type { CycleResult } from "../core/types.js";
import { getPolymarketClient } from "../exchanges/polymarket/client.js";
import { executeDecision } from "../exchanges/polymarket/execute.js";
import { fetchMidpointHistory } from "../exchanges/polymarket/history.js";
import { getMarketSnapshot } from "../exchanges/polymarket/market.js";
import type { MarketResolver } from "../exchanges/polymarket/markets.js";
import { getPublicClobClient } from "../exchanges/polymarket/publicClient.js";
import { decide } from "../llm/decide.js";
import { buildFeatures } from "./features.js";
import { evaluatePrefilter, type PrefilterConfig } from "./prefilter.js";

export type MarketConfig = {
  name: string;
  resolveMarket: MarketResolver;
  llmContext: string;
  maxSpread?: number;
  minSecondsToCloseBeforeTrade?: number;
  /** Overrides del pre-filtro por bot (ej. momentum más bajo en btc5m). */
  prefilter?: Partial<PrefilterConfig>;
  historyMinutes?: number;
};

function prefilterFromEnv(overrides?: Partial<PrefilterConfig>): PrefilterConfig {
  const env = getEnv();
  return {
    enabled: env.PREFILTER_ENABLED,
    minHistoryPoints: env.PREFILTER_MIN_HISTORY_POINTS,
    momentumPct: env.PREFILTER_MOMENTUM_PCT,
    spreadPercentile: env.PREFILTER_SPREAD_PERCENTILE,
    minVolatility: env.PREFILTER_MIN_VOLATILITY,
    ...overrides,
  };
}

export function makePolymarketStrategy(cfg: MarketConfig) {
  const env = getEnv();
  const log = logger.child({ market: cfg.name });
  const maxSpread = cfg.maxSpread ?? 0.1;
  const minSecondsToCloseBeforeTrade = cfg.minSecondsToCloseBeforeTrade ?? 5;
  const historyMinutes = cfg.historyMinutes ?? env.PREFILTER_HISTORY_MINUTES;
  const prefilterCfg = prefilterFromEnv(cfg.prefilter);

  return async function cycle(): Promise<CycleResult> {
    const market = await cfg.resolveMarket();
    const now = Date.now();
    const secondsToClose = market.endsAt !== null ? Math.max(0, Math.round((market.endsAt - now) / 1000)) : null;

    log.debug(
      { marketSlug: market.marketSlug, yes: market.yesTokenId, secondsToClose },
      "market resuelto",
    );

    if (secondsToClose !== null && secondsToClose < minSecondsToCloseBeforeTrade) {
      log.warn({ secondsToClose }, "mercado demasiado cerca de cerrar — HOLD");
      return holdResult(`mercado cierra en ${secondsToClose}s`);
    }

    const publicClient = getPublicClobClient();
    const [history, snap] = await Promise.all([
      fetchMidpointHistory(publicClient, market.yesTokenId, historyMinutes),
      getMarketSnapshot(publicClient, market.yesTokenId, market.noTokenId),
    ]);
    log.debug({ historyLen: history.length, snap }, "datos mercado");

    if (snap.yes.bestBid == null || snap.yes.bestAsk == null) {
      log.warn("sin precios YES — HOLD");
      return holdResult("sin precios");
    }
    if (snap.yes.spread != null && snap.yes.spread > maxSpread) {
      log.warn({ spread: snap.yes.spread, maxSpread }, "spread demasiado ancho — HOLD");
      return holdResult(`spread > ${maxSpread}`);
    }

    const features = buildFeatures(history, snap, {
      momentumWindowSec: env.PREFILTER_MOMENTUM_WINDOW_SEC,
    });

    const pre = evaluatePrefilter(features, prefilterCfg);
    if (!pre.pass) {
      log.info({ reason: pre.reason, features }, "pre-filtro: skip LLM");
      return holdResult(`prefilter: ${pre.reason}`);
    }
    log.info({ triggers: pre.triggers, features }, "pre-filtro: setup detectado");

    const snapshotForLlm = {
      market: {
        slug: market.marketSlug,
        question: market.question ?? null,
        secondsToClose,
      },
      prices: snap,
      features: {
        momentumShortPct: features.momentumShortPct,
        momentum30mPct: features.momentum30mPct,
        volatility: features.volatility,
        spreadP10: features.spreadP10,
        spreadSamples: features.spreadSamples,
      },
      history: features.historyCompact,
    };

    const decision = await decide({
      context:
        cfg.llmContext +
        " Usa 'history' (serie temporal del YES) y 'features' para detectar momentum y liquidez.",
      snapshot: snapshotForLlm as unknown as Record<string, unknown>,
    });
    log.info({ decision }, "decisión LLM");

    const { decision: safeDecision, check } = applyRisk(decision);
    if (!check.ok) {
      log.warn({ reason: check.reason }, "risk: skip");
      return {
        ts: Date.now(),
        decision: safeDecision,
        executed: false,
        reason_skip: check.reason,
      };
    }

    const { client } = await getPolymarketClient();
    const res = await executeDecision(client, market.yesTokenId, market.noTokenId, safeDecision);
    log.info({ res }, "resultado ejecución");

    return {
      ts: Date.now(),
      decision: safeDecision,
      executed: res.kind === "executed",
      ...(res.kind === "skipped" ? { reason_skip: res.reason } : {}),
      exchange_response: res,
    };
  };
}

function holdResult(reason: string): CycleResult {
  return {
    ts: Date.now(),
    decision: {
      action: "HOLD",
      limit_price: 0,
      size_usdc: 0,
      confidence: 0,
      reason_short: reason,
    },
    executed: false,
    reason_skip: reason,
  };
}
