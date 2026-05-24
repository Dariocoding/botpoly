import type { BacktestResult, ClosedTrade } from "./types.js";

export type BacktestMetrics = {
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  totalPnlUsdc: number;
  avgPnlUsdc: number;
  avgPnlPct: number;
  maxDrawdownUsdc: number;
  maxDrawdownPct: number;
  prefilterPassRatePct: number;
  stepsEvaluated: number;
  profitFactor: number | null;
  avgHoldSec: number;
};

export function computeMetrics(result: BacktestResult): BacktestMetrics {
  const trades = result.trades;
  const wins = trades.filter((t) => t.pnlUsdc > 0).length;
  const losses = trades.filter((t) => t.pnlUsdc <= 0).length;
  const totalPnl = trades.reduce((a, t) => a + t.pnlUsdc, 0);
  const grossWin = trades.filter((t) => t.pnlUsdc > 0).reduce((a, t) => a + t.pnlUsdc, 0);
  const grossLoss = Math.abs(trades.filter((t) => t.pnlUsdc < 0).reduce((a, t) => a + t.pnlUsdc, 0));
  const { maxDd, maxDdPct } = maxDrawdown(result.equityCurve);

  return {
    totalTrades: trades.length,
    wins,
    losses,
    winRatePct: trades.length ? (wins / trades.length) * 100 : 0,
    totalPnlUsdc: round2(totalPnl),
    avgPnlUsdc: trades.length ? round2(totalPnl / trades.length) : 0,
    avgPnlPct: trades.length ? round2(trades.reduce((a, t) => a + t.pnlPct, 0) / trades.length) : 0,
    maxDrawdownUsdc: round2(maxDd),
    maxDrawdownPct: round2(maxDdPct),
    prefilterPassRatePct:
      result.totalSteps > 0 ? round2((result.prefilterPassCount / result.totalSteps) * 100) : 0,
    stepsEvaluated: result.totalSteps,
    profitFactor: grossLoss > 0 ? round2(grossWin / grossLoss) : null,
    avgHoldSec: trades.length ? Math.round(trades.reduce((a, t) => a + t.holdSec, 0) / trades.length) : 0,
  };
}

function maxDrawdown(curve: Array<{ ts: number; equity: number }>): { maxDd: number; maxDdPct: number } {
  let peak = 0;
  let maxDd = 0;
  let maxDdPct = 0;
  for (const { equity } of curve) {
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDd) maxDd = dd;
    if (peak > 0 && (dd / peak) * 100 > maxDdPct) maxDdPct = (dd / peak) * 100;
  }
  return { maxDd, maxDdPct };
}

export function formatReport(result: BacktestResult, m: BacktestMetrics): string {
  const from = new Date(result.fromTs * 1000).toISOString();
  const to = new Date(result.toTs * 1000).toISOString();
  const lines = [
    "══════════════════════════════════════════",
    "  BOTPOLY BACKTEST (rule-based, sin Claude)",
    "══════════════════════════════════════════",
    `Token YES:     ${result.config.yesTokenId.slice(0, 20)}...`,
    `Periodo:       ${from} → ${to}`,
    `Días:          ${result.config.days} | Step: ${result.config.stepSec}s | Hold: ${result.config.holdSteps} steps`,
    `Orden:         $${result.config.orderUsdc} | Fee: ${result.config.feeBps} bps | Spread asumido: ${result.config.assumedSpread}`,
    "",
    "── Pre-filtro ──",
    `Pasos evaluados:     ${m.stepsEvaluated}`,
    `Pre-filtro PASS:     ${result.prefilterPassCount} (${m.prefilterPassRatePct}%)`,
    `Ahorro API estimado: ~${round2(100 - m.prefilterPassRatePct)}% menos llamadas vs sin filtro`,
    "",
    "── Trades simulados ──",
    `Total:           ${m.totalTrades}`,
    `Ganadores:       ${m.wins} | Perdedores: ${m.losses}`,
    `Win rate:        ${m.winRatePct}%`,
    `PnL total:       $${m.totalPnlUsdc}`,
    `PnL medio/trade: $${m.avgPnlUsdc} (${m.avgPnlPct}%)`,
    `Profit factor:   ${m.profitFactor ?? "n/a"}`,
    `Max drawdown:    $${m.maxDrawdownUsdc} (${m.maxDrawdownPct}%)`,
    `Hold medio:      ${m.avgHoldSec}s`,
  ];

  if (m.totalTrades === 0) {
    lines.push(
      "",
      "⚠ 0 trades: el mercado estuvo muy plano o la señal no cruzó umbrales.",
      "   Prueba otro token, menos --step, o baja PREFILTER_MOMENTUM_PCT en .env",
    );
  }

  if (result.openAtEnd) {
    lines.push("", "⚠ Posición abierta al final del período (no contada en PnL cerrado).");
  }

  const last5 = result.trades.slice(-5);
  if (last5.length) {
    lines.push("", "── Últimos 5 trades ──");
    for (const t of last5) {
      lines.push(
        `  ${fmtTs(t.entryTs)} → ${fmtTs(t.exitTs)} | $${t.pnlUsdc.toFixed(2)} (${t.pnlPct.toFixed(1)}%) | ${t.signal}`,
      );
    }
  }

  lines.push(
    "",
    "Nota: señal rule-based (momentum). No replica decisiones de Claude.",
    "      Usa para medir pre-filtro + viabilidad antes de arriesgar capital.",
    "══════════════════════════════════════════",
  );
  return lines.join("\n");
}

function fmtTs(sec: number): string {
  return new Date(sec * 1000).toISOString().slice(11, 19);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
