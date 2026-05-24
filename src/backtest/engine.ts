import { fetchMidpointHistory } from "../exchanges/polymarket/history.js";
import type { PricePoint } from "../exchanges/polymarket/history.js";
import { getPublicClobClient } from "../exchanges/polymarket/publicClient.js";
import { evaluatePrefilter } from "../strategies/prefilter.js";
import { buildFeaturesAtTime } from "./featuresAtTime.js";
import { computeMetrics, formatReport } from "./metrics.js";
import { ruleBasedSignal } from "./signal.js";
import { closeYesLong, openYesLong } from "./simulator.js";
import type { BacktestConfig, BacktestResult, ClosedTrade, SimPosition } from "./types.js";

/**
 * Replay walk-forward: en cada paso solo usa datos pasados.
 * Señal: rule-based (momentum). Pre-filtro: el mismo que en producción.
 */
export async function runBacktest(cfg: BacktestConfig): Promise<BacktestResult> {
  const client = getPublicClobClient();
  const minutes = cfg.days * 24 * 60;
  const allPoints = await fetchMidpointHistory(client, cfg.yesTokenId, minutes);

  if (allPoints.length < cfg.prefilter.minHistoryPoints + 5) {
    throw new Error(
      `Histórico insuficiente: ${allPoints.length} puntos para ${cfg.days} días. Prueba menos días o otro token.`,
    );
  }

  const fromTs = allPoints[0]!.t;
  const toTs = allPoints[allPoints.length - 1]!.t;

  const stepIndices = pickStepIndices(allPoints, cfg.stepSec, cfg.lookbackMinutes);
  const spreadHistory: number[] = [];
  const trades: ClosedTrade[] = [];
  let position: SimPosition | null = null;
  let positionOpenStep = -1;
  let positionSignal = "";
  let prefilterPassCount = 0;
  let equity = 0;
  const equityCurve: Array<{ ts: number; equity: number }> = [];

  for (let si = 0; si < stepIndices.length; si++) {
    const idx = stepIndices[si]!;
    const pt = allPoints[idx]!;
    const atTs = pt.t;

    spreadHistory.push(cfg.assumedSpread);
    if (spreadHistory.length > 200) spreadHistory.shift();

    const features = buildFeaturesAtTime(allPoints, idx, {
      atTs,
      momentumWindowSec: cfg.momentumWindowSec,
      lookbackMinutes: cfg.lookbackMinutes,
      spreadHistory,
      assumedSpread: cfg.assumedSpread,
    });

    if (!features) continue;

    const pre = evaluatePrefilter(features, cfg.prefilter);
    if (pre.pass) prefilterPassCount++;

    // Cerrar posición por tiempo de hold
    if (position && si - positionOpenStep >= cfg.holdSteps) {
      const closed = closeYesLong(
        position,
        atTs,
        pt.p,
        cfg.assumedSpread,
        cfg.feeBps,
        positionSignal + " | exit_hold",
      );
      trades.push(closed);
      equity += closed.pnlUsdc;
      equityCurve.push({ ts: atTs, equity });
      position = null;
    }

    if (!pre.pass) {
      equityCurve.push({ ts: atTs, equity });
      continue;
    }

    const signal = ruleBasedSignal(features, {
      momentumPct: cfg.prefilter.momentumPct,
    });

    if (position && signal.action === "SELL") {
      const closed = closeYesLong(
        position,
        atTs,
        pt.p,
        cfg.assumedSpread,
        cfg.feeBps,
        signal.reason,
      );
      trades.push(closed);
      equity += closed.pnlUsdc;
      position = null;
    }

    if (!position && signal.action === "BUY") {
      position = openYesLong(atTs, pt.p, cfg.assumedSpread, cfg.orderUsdc);
      positionOpenStep = si;
      positionSignal = signal.reason;
    }

    equityCurve.push({ ts: atTs, equity });
  }

  return {
    config: cfg,
    fromTs,
    toTs,
    totalSteps: stepIndices.length,
    prefilterPassCount,
    trades,
    openAtEnd: position,
    equityCurve,
  };
}

export async function runBacktestAndPrint(cfg: BacktestConfig): Promise<BacktestResult> {
  const result = await runBacktest(cfg);
  const metrics = computeMetrics(result);
  console.log(formatReport(result, metrics));
  return result;
}

/** Índices espaciados ~stepSec, con lookback mínimo al inicio. */
function pickStepIndices(points: PricePoint[], stepSec: number, lookbackMin: number): number[] {
  const minTs = points[0]!.t + lookbackMin * 60;
  const out: number[] = [];
  let nextTs = minTs;
  let j = 0;

  for (let i = 0; i < points.length; i++) {
    const t = points[i]!.t;
    while (j < i && points[j]!.t < t - lookbackMin * 60) j++;
    if (t < minTs) continue;
    if (t >= nextTs) {
      out.push(i);
      nextTs = t + stepSec;
    }
  }
  return out;
}
