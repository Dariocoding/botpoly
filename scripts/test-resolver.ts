/**
 * Script de verificación manual contra la Gamma API real.
 * Uso: npx tsx scripts/test-resolver.ts <slug>
 *
 * Lee un .env mínimo. No requiere claves reales para este test —
 * la Gamma API es pública.
 */
import { makeSlugResolver } from "../src/exchanges/polymarket/markets.js";

async function main() {
  const slug = process.argv[2];
  if (!slug) {
    console.error("Uso: npx tsx scripts/test-resolver.ts <slug>");
    process.exit(2);
  }
  const resolve = makeSlugResolver(slug);
  const m = await resolve();
  console.log(JSON.stringify(m, null, 2));
  if (m.endsAt) {
    console.log(`Faltan ${Math.round((m.endsAt - Date.now()) / 1000)}s para que cierre.`);
  }
  // Segunda llamada para verificar caché.
  const t0 = Date.now();
  await resolve();
  console.log(`Segunda llamada (cache): ${Date.now() - t0}ms`);
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
