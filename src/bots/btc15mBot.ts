import { getEnv } from "../config/env.js";
import { runLoop } from "../core/clock.js";
import { makeSlugResolver, makeStaticResolver, type MarketResolver } from "../exchanges/polymarket/markets.js";
import { makePolymarketStrategy } from "../strategies/polymarket.strategy.js";

export async function runBtc15mBot(): Promise<void> {
  const env = getEnv();
  const resolveMarket = pickResolver(env);

  const cycle = makePolymarketStrategy({
    name: "btc-15m",
    resolveMarket,
    llmContext:
      "Polymarket: mercado BTC short-term 15min (binario YES/NO). " +
      "Ventana corta — sé conservador. Probabilidades YES/NO en [0,1]. " +
      "Decide BUY YES o BUY NO; usa limit_price=0 para market FOK.",
    maxSpread: 0.07,
    minSecondsToCloseBeforeTrade: 30,
    historyMinutes: 20,
    prefilter: { momentumPct: 2 },
  });

  await runLoop(async () => {
    await cycle();
  }, {
    name: "btc15m",
    intervalMs: 30_000,
    backoffMs: 10_000,
    runOnStart: true,
  });
}

function pickResolver(env: ReturnType<typeof getEnv>): MarketResolver {
  if (env.POLY_BTC15M_SLUG) {
    return makeSlugResolver(env.POLY_BTC15M_SLUG, { refreshBeforeMs: 30_000, maxAgeMs: 45_000 });
  }
  if (env.POLY_BTC15M_YES && env.POLY_BTC15M_NO) {
    return makeStaticResolver(env.POLY_BTC15M_YES, env.POLY_BTC15M_NO);
  }
  throw new Error("Configura POLY_BTC15M_SLUG (recomendado) o POLY_BTC15M_YES + POLY_BTC15M_NO en .env");
}
