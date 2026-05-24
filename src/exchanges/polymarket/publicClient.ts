import { Chain, ClobClient } from "@polymarket/clob-client-v2";
import { getEnv } from "../../config/env.js";

let publicClient: ClobClient | null = null;

/** Cliente CLOB sin auth — suficiente para libro, precios e histórico. */
export function getPublicClobClient(): ClobClient {
  if (publicClient) return publicClient;
  const env = getEnv();
  const chainId = env.POLY_CHAIN === "POLYGON" ? Chain.POLYGON : Chain.AMOY;
  publicClient = new ClobClient({ host: env.POLY_CLOB_HOST, chain: chainId });
  return publicClient;
}
