/**
 * Backtest walk-forward sobre histórico CLOB de Polymarket.
 *
 * Uso:
 *   npx tsx scripts/backtest.ts --token <YES_TOKEN_ID> [--days 14] [--step 60]
 *   npx tsx scripts/backtest.ts --slug microstrategy-sell-any-bitcoin-in-2025
 *
 * No requiere POLY_PK. No llama a Claude (señal rule-based + mismo pre-filtro).
 */
import "dotenv/config";
import { getEnv } from "../src/config/env.js";
import { runBacktestAndPrint } from "../src/backtest/engine.js";
import type { BacktestConfig } from "../src/backtest/types.js";
import { makeSlugResolver } from "../src/exchanges/polymarket/markets.js";
import type { PrefilterConfig } from "../src/strategies/prefilter.js";

function parseArgs() {
  const args = process.argv.slice(2);
  const out: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const val = args[i + 1] && !args[i + 1]!.startsWith("--") ? args[++i]! : "true";
      out[key] = val;
    }
  }
  return out;
}

function prefilterFromEnv(): PrefilterConfig {
  const env = getEnv();
  return {
    enabled: env.PREFILTER_ENABLED,
    minHistoryPoints: env.PREFILTER_MIN_HISTORY_POINTS,
    momentumPct: env.PREFILTER_MOMENTUM_PCT,
    spreadPercentile: env.PREFILTER_SPREAD_PERCENTILE,
    minVolatility: env.PREFILTER_MIN_VOLATILITY,
  };
}

async function resolveYesToken(args: Record<string, string>): Promise<string> {
  if (args.token) return args.token;
  const slug = args.slug;
  if (!slug) {
    console.error(
      "Uso:\n" +
        "  npx tsx scripts/backtest.ts --token <YES_TOKEN_ID> [--days 14] [--step 60]\n" +
        "  npx tsx scripts/backtest.ts --slug <event_slug> [--days 14]",
    );
    process.exit(2);
  }
  const resolved = await makeSlugResolver(slug)();
  console.log(`Resuelto slug '${slug}' → market=${resolved.marketSlug}`);
  return resolved.yesTokenId;
}

async function main() {
  const args = parseArgs();
  const env = getEnv();
  const yesTokenId = await resolveYesToken(args);

  const cfg: BacktestConfig = {
    yesTokenId,
    days: Number(args.days ?? "14"),
    stepSec: Number(args.step ?? "60"),
    lookbackMinutes: Number(args.lookback ?? String(env.PREFILTER_HISTORY_MINUTES)),
    holdSteps: Number(args.hold ?? "5"),
    orderUsdc: Number(args.size ?? String(env.MAX_ORDER_USDC)),
    feeBps: Number(args.feeBps ?? "100"),
    assumedSpread: Number(args.spread ?? "0.02"),
    prefilter: prefilterFromEnv(),
    momentumWindowSec: env.PREFILTER_MOMENTUM_WINDOW_SEC,
  };

  await runBacktestAndPrint(cfg);
}

main().catch((err) => {
  console.error("Backtest falló:", err);
  process.exit(1);
});
