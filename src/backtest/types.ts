import type { PrefilterConfig } from "../strategies/prefilter.js";

export type BacktestConfig = {
  /** Token YES del mercado a simular. */
  yesTokenId: string;
  /** Días de histórico a cargar. */
  days: number;
  /** Segundos entre evaluaciones (si no hay punto exacto, usa el más cercano). */
  stepSec: number;
  /** Ventana de lookback para features (minutos). */
  lookbackMinutes: number;
  /** Pasos de simulación antes de cerrar posición (× stepSec). */
  holdSteps: number;
  /** Tamaño por trade en USDC. */
  orderUsdc: number;
  /** Fee taker en basis points (100 = 1%). */
  feeBps: number;
  /** Spread asumido si no hay libro histórico (0.02 = 2¢). */
  assumedSpread: number;
  prefilter: PrefilterConfig;
  momentumWindowSec: number;
};

export type SimPosition = {
  side: "YES";
  entryTs: number;
  entryMid: number;
  entryAsk: number;
  sizeUsdc: number;
  shares: number;
};

export type ClosedTrade = {
  entryTs: number;
  exitTs: number;
  entryAsk: number;
  exitBid: number;
  sizeUsdc: number;
  pnlUsdc: number;
  pnlPct: number;
  holdSec: number;
  signal: string;
};

export type BacktestStepStats = {
  ts: number;
  prefilterPass: boolean;
  traded: boolean;
};

export type BacktestResult = {
  config: BacktestConfig;
  fromTs: number;
  toTs: number;
  totalSteps: number;
  prefilterPassCount: number;
  trades: ClosedTrade[];
  openAtEnd: SimPosition | null;
  equityCurve: Array<{ ts: number; equity: number }>;
};
