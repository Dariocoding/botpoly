import { getEnv } from "../config/env.js";
import { runLoop } from "../core/clock.js";
import { makeSlugResolver, makeStaticResolver, type MarketResolver } from "../exchanges/polymarket/markets.js";
import { makePolymarketStrategy } from "../strategies/polymarket.strategy.js";

export async function runBtc5mBot(): Promise<void> {
  const env = getEnv();
  const resolveMarket = pickResolver(env);

  const cycle = makePolymarketStrategy({
    name: "btc-5m",
    resolveMarket,
    llmContext:
      "Polymarket: mercado BTC short-term 5min (binario YES/NO sobre 'BTC sube' o equivalente). " +
      "Ventana muy corta — sé MUY conservador con el tamaño y exige confianza alta. " +
      "Probabilidades YES/NO en [0,1]. Decide BUY YES o BUY NO; usa limit_price=0 para market FOK.",
    maxSpread: 0.05,
    minSecondsToCloseBeforeTrade: 20,
    historyMinutes: 15,
    prefilter: { momentumPct: 1.5, minHistoryPoints: 5 },
  });

  await runLoop(async () => {
    await cycle();
  }, {
    name: "btc5m",
    intervalMs: 15_000,
    backoffMs: 5_000,
    runOnStart: true,
  });
}

function pickResolver(env: ReturnType<typeof getEnv>): MarketResolver {
  if (env.POLY_BTC5M_SLUG) {
    return makeSlugResolver(env.POLY_BTC5M_SLUG, { refreshBeforeMs: 20_000, maxAgeMs: 20_000 });
  }
  if (env.POLY_BTC5M_YES && env.POLY_BTC5M_NO) {
    return makeStaticResolver(env.POLY_BTC5M_YES, env.POLY_BTC5M_NO);
  }
  throw new Error("Configura POLY_BTC5M_SLUG (recomendado) o POLY_BTC5M_YES + POLY_BTC5M_NO en .env");
}
