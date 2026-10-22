/**
 * S7 — the dev-start staleness check (vite.config.ts → SEGMENT_PLUGINS). When `npm run dev` starts,
 * ./stale.ts compares each mirrored page's compiled `deployment/web/pages/<Page>.js` (the last F5)
 * with its fixture (the last pull) and prints the result: one line when every widget's name and
 * classes are identical — and it says exactly that, since nothing else is compared — and every
 * differing widget (or why a page cannot be checked) and which side is older when not. The shell's banner shows the same check, live
 * (src/app/provenance.ts → `stale`, re-run whenever a compiled page or fixture changes).
 *
 * Loaded with plain Node, never inside Vitest: erasable-only TypeScript, explicit `.ts` imports.
 * The config is read per server, so a server started with MIRROR_CHECKOUT checks that copy.
 */
import type { Plugin } from "vite";
import { loadConfig } from "../../src/config.ts";
import { checkStale, formatStale, staleSummary } from "./stale.ts";

const staleOnStart: Plugin = {
  name: "mirror:stale",
  apply: "serve",
  configureServer(server) {
    const log = server.config.logger;
    try {
      const report = checkStale(loadConfig());
      const lines = formatStale(report);
      if (report.inSync) log.info(`[mirror:stale] ${staleSummary(report)}`, { timestamp: true });
      else log.warn(`[mirror:stale] ${staleSummary(report)} — the banner shows it too:\n${lines.map((l) => `  ${l}`).join("\n")}`, { timestamp: true });
    } catch (e) {
      log.warn(`[mirror:stale] could not check staleness: ${(e as Error).message}`, { timestamp: true });
    }
  },
};

export default staleOnStart;
