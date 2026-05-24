import { getEnv } from "../config/env.js";
import { runLoop } from "../core/clock.js";
import { makeSlugResolver, makeStaticResolver, type MarketResolver } from "../exchanges/polymarket/markets.js";
import { makePolymarketStrategy } from "../strategies/polymarket.strategy.js";

export async function runPolymarketBot(): Promise<void> {
  const env = getEnv();
  const resolveMarket = pickResolver(env);

  const cycle = makePolymarketStrategy({
    name: "polymarket",
    resolveMarket,
    llmContext:
      "Polymarket binary market YES/NO. Probabilidades en [0,1]. Decide BUY YES/NO con precio límite o 0 para market FOK.",
  });

  await runLoop(async () => {
    await cycle();
  }, {
    name: "polymarket",
    intervalMs: 30_000,
    backoffMs: 10_000,
    runOnStart: true,
  });
}

function pickResolver(env: ReturnType<typeof getEnv>): MarketResolver {
  if (env.POLY_MARKET_SLUG) {
    return makeSlugResolver(env.POLY_MARKET_SLUG, { refreshBeforeMs: 60_000, maxAgeMs: 5 * 60_000 });
  }
  if (env.POLY_MARKET_TOKEN_YES && env.POLY_MARKET_TOKEN_NO) {
    return makeStaticResolver(env.POLY_MARKET_TOKEN_YES, env.POLY_MARKET_TOKEN_NO);
  }
  throw new Error(
    "Configura POLY_MARKET_SLUG (recomendado) o POLY_MARKET_TOKEN_YES + POLY_MARKET_TOKEN_NO en .env",
  );
}
