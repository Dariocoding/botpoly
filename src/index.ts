import { logger } from "./core/logger.js";
import { runPolymarketBot } from "./bots/polymarketBot.js";
import { runBtc5mBot } from "./bots/btc5mBot.js";
import { runBtc15mBot } from "./bots/btc15mBot.js";

const BOTS = {
  polymarket: runPolymarketBot,
  btc5m: runBtc5mBot,
  btc15m: runBtc15mBot,
} as const;

type BotName = keyof typeof BOTS;

async function main() {
  const arg = process.argv[2] as BotName | undefined;
  if (!arg || !(arg in BOTS)) {
    logger.error(
      { available: Object.keys(BOTS) },
      "Uso: npm run start -- <bot> | bots disponibles abajo",
    );
    process.exit(1);
  }
  logger.info({ bot: arg }, "iniciando bot");
  await BOTS[arg]();
}

main().catch((err) => {
  logger.fatal({ err }, "fallo fatal");
  process.exit(1);
});
