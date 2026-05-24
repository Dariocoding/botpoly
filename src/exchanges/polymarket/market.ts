import { Side, type ClobClient } from "@polymarket/clob-client-v2";

export type MarketSnapshot = {
  yes: {
    tokenId: string;
    bestBid: number | null;
    bestAsk: number | null;
    midpoint: number | null;
    spread: number | null;
    lastTrade: number | null;
  };
  no: {
    tokenId: string;
    bestBid: number | null;
    bestAsk: number | null;
  };
};

export async function getMarketSnapshot(
  client: ClobClient,
  yesTokenId: string,
  noTokenId: string,
): Promise<MarketSnapshot> {
  const [yesBuy, yesSell, mid, sprd, last, noBuy, noSell] = await Promise.all([
    client.getPrice(yesTokenId, "BUY").catch(() => null),
    client.getPrice(yesTokenId, "SELL").catch(() => null),
    client.getMidpoint(yesTokenId).catch(() => null),
    client.getSpread(yesTokenId).catch(() => null),
    client.getLastTradePrice(yesTokenId).catch(() => null),
    client.getPrice(noTokenId, "BUY").catch(() => null),
    client.getPrice(noTokenId, "SELL").catch(() => null),
  ]);

  return {
    yes: {
      tokenId: yesTokenId,
      bestBid: toNum(yesBuy),
      bestAsk: toNum(yesSell),
      midpoint: toNum(mid),
      spread: toNum(sprd),
      lastTrade: toNum(last),
    },
    no: {
      tokenId: noTokenId,
      bestBid: toNum(noBuy),
      bestAsk: toNum(noSell),
    },
  };
}

function toNum(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof v === "object" && v !== null && "price" in v) {
    return toNum((v as { price: unknown }).price);
  }
  return null;
}

export { Side };
