import type { ClosedTrade, SimPosition } from "./types.js";

export function openYesLong(
  ts: number,
  mid: number,
  spread: number,
  sizeUsdc: number,
): SimPosition {
  const entryAsk = clamp(mid + spread / 2);
  const shares = sizeUsdc / entryAsk;
  return {
    side: "YES",
    entryTs: ts,
    entryMid: mid,
    entryAsk,
    sizeUsdc,
    shares,
  };
}

export function closeYesLong(
  pos: SimPosition,
  exitTs: number,
  mid: number,
  spread: number,
  feeBps: number,
  signal: string,
): ClosedTrade {
  const exitBid = clamp(mid - spread / 2);
  const gross = pos.shares * exitBid - pos.sizeUsdc;
  const fees = (pos.sizeUsdc + pos.shares * exitBid) * (feeBps / 10_000);
  const pnlUsdc = gross - fees;
  const pnlPct = (pnlUsdc / pos.sizeUsdc) * 100;
  return {
    entryTs: pos.entryTs,
    exitTs,
    entryAsk: pos.entryAsk,
    exitBid,
    sizeUsdc: pos.sizeUsdc,
    pnlUsdc,
    pnlPct,
    holdSec: exitTs - pos.entryTs,
    signal,
  };
}

function clamp(p: number): number {
  return Math.min(0.99, Math.max(0.01, p));
}
