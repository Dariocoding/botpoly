import { logger } from "./logger.js";

export type LoopOptions = {
  name: string;
  intervalMs: number;
  /** Si una iteración falla, espera `backoffMs` antes de la siguiente. */
  backoffMs?: number;
  /** Si true, ejecuta inmediatamente al arrancar. */
  runOnStart?: boolean;
};

/**
 * Lanza un bucle que ejecuta `task` cada `intervalMs`, con shutdown limpio en SIGINT/SIGTERM.
 * Garantiza que nunca se solapen dos ejecuciones del mismo bot.
 */
export async function runLoop(task: () => Promise<void>, opts: LoopOptions): Promise<void> {
  const log = logger.child({ loop: opts.name });
  let stop = false;
  let running = false;

  const shutdown = (sig: string) => {
    log.warn({ sig }, "shutdown solicitado");
    stop = true;
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  const tick = async () => {
    if (running) {
      log.debug("tick saltado: iteración previa aún en curso");
      return;
    }
    running = true;
    const t0 = Date.now();
    try {
      await task();
      log.debug({ ms: Date.now() - t0 }, "tick ok");
    } catch (err) {
      log.error({ err }, "tick error");
      if (opts.backoffMs) await sleep(opts.backoffMs);
    } finally {
      running = false;
    }
  };

  if (opts.runOnStart) await tick();
  while (!stop) {
    await sleep(opts.intervalMs);
    if (stop) break;
    await tick();
  }
  log.info("loop terminado");
}

export function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}
