/**
 * Buffer en memoria de spreads observados por token YES.
 * Alimenta el percentil P10 del pre-filtro (no disponible vía API histórica).
 */
const MAX_SAMPLES = 120;

type Sample = { ts: number; spread: number };

const buffers = new Map<string, Sample[]>();

export function recordSpread(yesTokenId: string, spread: number): void {
  if (!Number.isFinite(spread) || spread < 0) return;
  let buf = buffers.get(yesTokenId);
  if (!buf) {
    buf = [];
    buffers.set(yesTokenId, buf);
  }
  buf.push({ ts: Date.now(), spread });
  if (buf.length > MAX_SAMPLES) buf.shift();
}

export function spreadPercentile(yesTokenId: string, pctl: number): number | null {
  const buf = buffers.get(yesTokenId);
  if (!buf || buf.length < 10) return null;
  const sorted = [...buf].map((s) => s.spread).sort((a, b) => a - b);
  const idx = Math.floor((pctl / 100) * (sorted.length - 1));
  return sorted[idx] ?? null;
}

export function spreadSampleCount(yesTokenId: string): number {
  return buffers.get(yesTokenId)?.length ?? 0;
}
