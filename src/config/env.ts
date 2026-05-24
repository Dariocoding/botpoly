import "dotenv/config";
import { z } from "zod";

const Bool = z
  .string()
  .transform((v) => v.toLowerCase() === "true")
  .pipe(z.boolean());

const TokenId = z
  .string()
  .regex(/^\d+$/, "token id debe ser un entero decimal grande (sin 0x)")
  .optional();

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  DRY_RUN: Bool.default("true"),

  ANTHROPIC_API_KEY: z.string().min(1, "ANTHROPIC_API_KEY requerido"),
  ANTHROPIC_MODEL: z.string().default("claude-sonnet-4-5"),

  POLY_PK: z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/, "POLY_PK debe ser un hex de 32 bytes (0x...)")
    .optional(),
  POLY_CLOB_HOST: z.string().url().default("https://clob.polymarket.com"),
  POLY_CHAIN: z.enum(["POLYGON", "AMOY"]).default("POLYGON"),
  POLY_CLOB_API_KEY: z.string().optional(),
  POLY_CLOB_SECRET: z.string().optional(),
  POLY_CLOB_PASSPHRASE: z.string().optional(),
  POLY_TICK_SIZE: z.enum(["0.1", "0.01", "0.001", "0.0001"]).default("0.01"),

  // Mercado binario "principal" (manual). Usa SLUG (event o market) o IDs fijos.
  POLY_MARKET_SLUG: z.string().optional(),
  POLY_MARKET_TOKEN_YES: TokenId,
  POLY_MARKET_TOKEN_NO: TokenId,

  // BTC corto plazo en Polymarket. Para mercados rolling, usa el slug del evento.
  POLY_BTC5M_SLUG: z.string().optional(),
  POLY_BTC5M_YES: TokenId,
  POLY_BTC5M_NO: TokenId,
  POLY_BTC15M_SLUG: z.string().optional(),
  POLY_BTC15M_YES: TokenId,
  POLY_BTC15M_NO: TokenId,

  MAX_ORDER_USDC: z.coerce.number().positive().default(2),
  MAX_DAILY_LOSS_USDC: z.coerce.number().positive().default(5),
  MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.75),

  // Pre-filtro: solo llama a Claude si hay setup técnico (ahorra API + ruido).
  PREFILTER_ENABLED: Bool.default("true"),
  PREFILTER_HISTORY_MINUTES: z.coerce.number().positive().default(30),
  PREFILTER_MIN_HISTORY_POINTS: z.coerce.number().int().positive().default(8),
  PREFILTER_MOMENTUM_PCT: z.coerce.number().positive().default(2.5),
  PREFILTER_MOMENTUM_WINDOW_SEC: z.coerce.number().int().positive().default(120),
  PREFILTER_SPREAD_PERCENTILE: z.coerce.number().min(1).max(50).default(10),
  PREFILTER_MIN_VOLATILITY: z.coerce.number().nonnegative().default(0.003),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Configuración inválida en .env:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}
