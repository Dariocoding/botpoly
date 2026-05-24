import { Chain, ClobClient, type ApiKeyCreds } from "@polymarket/clob-client-v2";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { polygon, polygonAmoy } from "viem/chains";
import { getEnv } from "../../config/env.js";
import { logger } from "../../core/logger.js";

const env = getEnv();
const log = logger.child({ mod: "poly.client" });

export type PolyContext = {
  client: ClobClient;
  creds: ApiKeyCreds;
};

let cached: PolyContext | null = null;

export async function getPolymarketClient(): Promise<PolyContext> {
  if (cached) return cached;
  if (!env.POLY_PK) {
    throw new Error("POLY_PK no configurada — necesaria para firmar órdenes en Polymarket.");
  }

  const chain = env.POLY_CHAIN === "POLYGON" ? polygon : polygonAmoy;
  const chainId = env.POLY_CHAIN === "POLYGON" ? Chain.POLYGON : Chain.AMOY;

  const account = privateKeyToAccount(env.POLY_PK as `0x${string}`);
  const walletClient = createWalletClient({ account, chain, transport: http() });

  // Si ya tenemos credenciales L2 en .env, las usamos. Si no, las derivamos.
  let creds: ApiKeyCreds;
  if (env.POLY_CLOB_API_KEY && env.POLY_CLOB_SECRET && env.POLY_CLOB_PASSPHRASE) {
    creds = {
      key: env.POLY_CLOB_API_KEY,
      secret: env.POLY_CLOB_SECRET,
      passphrase: env.POLY_CLOB_PASSPHRASE,
    };
    log.info("usando credenciales CLOB L2 desde .env");
  } else {
    log.info("derivando credenciales CLOB L2 vía firma L1 (createOrDeriveApiKey)");
    const l1 = new ClobClient({ host: env.POLY_CLOB_HOST, chain: chainId, signer: walletClient });
    creds = await l1.createOrDeriveApiKey();
    log.warn(
      { key: creds.key },
      "credenciales L2 derivadas — guárdalas en .env (POLY_CLOB_API_KEY/SECRET/PASSPHRASE) para evitar firmar L1 cada vez",
    );
  }

  const client = new ClobClient({
    host: env.POLY_CLOB_HOST,
    chain: chainId,
    signer: walletClient,
    creds,
    throwOnError: true,
  });

  cached = { client, creds };
  return cached;
}
