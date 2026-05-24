import { logger } from "../../core/logger.js";

const GAMMA = "https://gamma-api.polymarket.com";
const log = logger.child({ mod: "poly.markets" });

export type ResolvedMarket = {
  yesTokenId: string;
  noTokenId: string;
  marketSlug: string;
  eventSlug?: string | undefined;
  marketId?: string | undefined;
  conditionId?: string | undefined;
  question?: string | undefined;
  /** Epoch ms, o null si el mercado no expira. */
  endsAt: number | null;
};

export type MarketResolver = () => Promise<ResolvedMarket>;

export type ResolverOptions = {
  /** Si el mercado actual cierra en <= refreshBeforeMs, fuerza re-fetch. Default 30 s. */
  refreshBeforeMs?: number;
  /** TTL máximo del caché aunque el mercado no esté cerca de cerrar. Default 60 s. */
  maxAgeMs?: number;
};

type GammaMarket = {
  id?: string;
  slug?: string;
  question?: string;
  conditionId?: string;
  clobTokenIds?: string | string[];
  outcomes?: string | string[];
  active?: boolean;
  closed?: boolean;
  archived?: boolean;
  acceptingOrders?: boolean;
  endDate?: string | null;
  end_date_iso?: string | null;
};

type GammaEvent = {
  id?: string;
  slug?: string;
  markets?: GammaMarket[];
};

/* ---------------- HTTP helpers ---------------- */

async function fetchEventBySlug(slug: string): Promise<GammaEvent | null> {
  const url = `${GAMMA}/events/slug/${encodeURIComponent(slug)}`;
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`gamma /events/slug ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as unknown;
  // Algunas variantes devuelven { event: {...} } y otras el evento directamente.
  if (json && typeof json === "object" && "markets" in (json as Record<string, unknown>)) {
    return json as GammaEvent;
  }
  if (json && typeof json === "object" && "event" in (json as Record<string, unknown>)) {
    return (json as { event: GammaEvent }).event;
  }
  return null;
}

async function fetchMarketsBySlug(slug: string): Promise<GammaMarket[]> {
  const url = `${GAMMA}/markets?slug=${encodeURIComponent(slug)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`gamma /markets?slug ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as unknown;
  if (Array.isArray(json)) return json as GammaMarket[];
  if (json && typeof json === "object" && "data" in (json as Record<string, unknown>)) {
    const data = (json as { data: unknown }).data;
    return Array.isArray(data) ? (data as GammaMarket[]) : [];
  }
  return [];
}

/* ---------------- Parsing & selection ---------------- */

function parseStringArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === "string") {
    try {
      const arr = JSON.parse(v);
      return Array.isArray(arr) ? arr.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function endsAtMs(m: GammaMarket): number | null {
  const s = m.endDate ?? m.end_date_iso ?? null;
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

function isTradeable(m: GammaMarket, now: number): boolean {
  if (m.closed === true) return false;
  if (m.archived === true) return false;
  if (m.acceptingOrders === false) return false;
  if (m.active === false) return false;
  const e = endsAtMs(m);
  if (e !== null && e <= now) return false;
  return true;
}

function pickActiveMarket(markets: GammaMarket[]): GammaMarket | null {
  const now = Date.now();
  const candidates = markets.filter((m) => isTradeable(m, now));
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const ea = endsAtMs(a) ?? Number.POSITIVE_INFINITY;
    const eb = endsAtMs(b) ?? Number.POSITIVE_INFINITY;
    return ea - eb;
  });
  return candidates[0] ?? null;
}

function toResolved(m: GammaMarket, eventSlug?: string): ResolvedMarket {
  const tokens = parseStringArray(m.clobTokenIds);
  const outcomes = parseStringArray(m.outcomes).map((s) => s.toLowerCase());
  if (tokens.length < 2) {
    throw new Error(`Mercado '${m.slug ?? m.id}' sin clobTokenIds binarios: ${JSON.stringify(m.clobTokenIds)}`);
  }

  // Mapear "Yes"/"No" (o sinónimos "Up"/"Down") a sus token IDs.
  const yesIdx = outcomes.findIndex((o) => o === "yes" || o === "up");
  const noIdx = outcomes.findIndex((o) => o === "no" || o === "down");
  const yes = yesIdx >= 0 ? tokens[yesIdx] : tokens[0];
  const no = noIdx >= 0 ? tokens[noIdx] : tokens[1];
  if (!yes || !no) {
    throw new Error(`Mercado '${m.slug ?? m.id}' no mapea YES/NO; outcomes=${JSON.stringify(outcomes)}`);
  }

  return {
    yesTokenId: yes,
    noTokenId: no,
    marketSlug: m.slug ?? "",
    eventSlug,
    marketId: m.id,
    conditionId: m.conditionId,
    question: m.question,
    endsAt: endsAtMs(m),
  };
}

/* ---------------- Public resolvers ---------------- */

/**
 * Construye un resolver que mantiene caché en memoria, refresca antes del cierre
 * y serializa peticiones concurrentes (single-flight).
 */
export function makeSlugResolver(slug: string, opts: ResolverOptions = {}): MarketResolver {
  const refreshBeforeMs = opts.refreshBeforeMs ?? 30_000;
  const maxAgeMs = opts.maxAgeMs ?? 60_000;

  let cache: { fetchedAt: number; market: ResolvedMarket } | null = null;
  let inflight: Promise<ResolvedMarket> | null = null;

  return async function resolve(): Promise<ResolvedMarket> {
    const now = Date.now();
    if (cache) {
      const fresh = now - cache.fetchedAt < maxAgeMs;
      const stillValid = cache.market.endsAt === null || cache.market.endsAt - now > refreshBeforeMs;
      if (fresh && stillValid) return cache.market;
    }
    if (inflight) return inflight;

    inflight = (async () => {
      try {
        const ev = await fetchEventBySlug(slug);
        let market: GammaMarket | null = null;
        let eventSlug: string | undefined;
        if (ev?.markets?.length) {
          market = pickActiveMarket(ev.markets);
          eventSlug = ev.slug ?? slug;
        }
        if (!market) {
          const list = await fetchMarketsBySlug(slug);
          market = pickActiveMarket(list);
        }
        if (!market) {
          throw new Error(`No hay mercado activo en Polymarket para slug='${slug}'`);
        }
        const resolved = toResolved(market, eventSlug);
        cache = { fetchedAt: Date.now(), market: resolved };
        log.info(
          {
            slug,
            marketSlug: resolved.marketSlug,
            endsInSec: resolved.endsAt ? Math.round((resolved.endsAt - Date.now()) / 1000) : null,
          },
          "mercado resuelto",
        );
        return resolved;
      } finally {
        inflight = null;
      }
    })();

    return inflight;
  };
}

/** Resolver trivial que envuelve un par de token IDs ya conocidos. */
export function makeStaticResolver(
  yesTokenId: string,
  noTokenId: string,
  marketSlug = "static",
): MarketResolver {
  const m: ResolvedMarket = { yesTokenId, noTokenId, marketSlug, endsAt: null };
  return async () => m;
}
