import { anthropic, MODEL } from "./client.js";
import { DecisionSchema, type Decision } from "../core/types.js";
import { logger } from "../core/logger.js";

const log = logger.child({ mod: "llm" });

const SYSTEM = `Eres el motor de decisión de un bot de trading.
Recibes un snapshot compacto de mercado y debes responder ÚNICAMENTE con un objeto JSON válido
que cumpla este contrato (sin texto extra, sin Markdown, sin code fences):

{
  "action": "BUY" | "SELL" | "HOLD",
  "side": "YES" | "NO" | "LONG" | "SHORT" (opcional, según contexto),
  "limit_price": number >= 0,
  "size_usdc": number >= 0,
  "confidence": number entre 0 y 1,
  "reason_short": string corto (<=240 chars)
}

Reglas:
- Si la señal es débil o ambigua, devuelve action="HOLD" con confidence baja.
- Nunca inventes datos: solo razona sobre el snapshot dado.
- Sé conservador: prefieres no operar a operar con confianza baja.
- limit_price para Polymarket está entre 0 y 1 (probabilidad). Para BTC, USD.`;

export type DecideOpts = {
  /** Contexto humano del bot (p.ej. "Polymarket - mercado X") */
  context: string;
  /** Datos crudos para el modelo, ya filtrados y compactos. */
  snapshot: Record<string, unknown>;
  /** Reintentos ante JSON inválido. */
  retries?: number;
};

export async function decide(opts: DecideOpts): Promise<Decision> {
  const userPayload = JSON.stringify({ context: opts.context, snapshot: opts.snapshot });
  const retries = opts.retries ?? 1;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const t0 = Date.now();
    const resp = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 600,
      system: SYSTEM,
      messages: [{ role: "user", content: userPayload }],
    });
    const text = extractText(resp.content);
    log.debug({ ms: Date.now() - t0, usage: resp.usage, attempt }, "llm response");

    const json = tryParseJson(text);
    if (!json) {
      log.warn({ raw: text.slice(0, 400) }, "respuesta LLM no es JSON");
      continue;
    }
    const parsed = DecisionSchema.safeParse(json);
    if (!parsed.success) {
      log.warn({ issues: parsed.error.issues, json }, "decisión inválida");
      continue;
    }
    return parsed.data;
  }

  log.error("LLM no devolvió decisión válida; defaulting a HOLD");
  return {
    action: "HOLD",
    limit_price: 0,
    size_usdc: 0,
    confidence: 0,
    reason_short: "fallback: respuesta LLM inválida",
  };
}

function extractText(content: Anthropic.ContentBlock[] | unknown[]): string {
  return (content as Array<{ type: string; text?: string }>)
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text as string)
    .join("\n")
    .trim();
}

function tryParseJson(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      return JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
}

// Re-import type after extractText to keep types in one place.
import type Anthropic from "@anthropic-ai/sdk";
