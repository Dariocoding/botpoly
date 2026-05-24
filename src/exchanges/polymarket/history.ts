import type { ClobClient } from "@polymarket/clob-client-v2";

export type PricePoint = { t: number; p: number };

/**
 * Serie de precios (midpoint proxy) del token YES vía CLOB `getPricesHistory`.
 * `t` en segundos unix; `p` probabilidad 0..1.
 */
export async function fetchMidpointHistory(
  client: ClobClient,
  tokenId: string,
  minutes = 30,
): Promise<PricePoint[]> {
  const endTs = Math.floor(Date.now() / 1000);
  const startTs = endTs - minutes * 60;
  const raw = await client.getPricesHistory({ market: tokenId, startTs, endTs });
  const series = normalizePriceSeries(raw);
  return series
    .map((pt) => ({ t: Number(pt.t), p: Number(pt.p) }))
    .filter((pt) => Number.isFinite(pt.t) && Number.isFinite(pt.p))
    .sort((a, b) => a.t - b.t);
}

function normalizePriceSeries(raw: unknown): Array<{ t: number; p: number }> {
  if (Array.isArray(raw)) return raw as Array<{ t: number; p: number }>;
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    if (Array.isArray(o.history)) return o.history as Array<{ t: number; p: number }>;
    if (Array.isArray(o.data)) return o.data as Array<{ t: number; p: number }>;
  }
  return [];
}
