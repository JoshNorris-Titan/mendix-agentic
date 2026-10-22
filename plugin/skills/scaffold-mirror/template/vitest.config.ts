/**
 * Vitest config for the widget golden tests (`npm test`): the shared Vite base (aliases, dedupe,
 * fs.allow) plus jsdom. Starter version of Titan Time's `ui/vitest.config.ts`, cut down to what
 * the starter ships: `test/golden/` (the harness that renders a mirror component and the REAL
 * Mendix widget from the install side by side and compares their DOM) and `test/S2/` (the core
 * widget contract: inputs, buttons, data view, list view, tab container, texts). Titan Time's
 * other tiers tested its own pages and fixtures and were left behind.
 *
 * Run it after every Studio Pro upgrade: it is what says the component library still matches the
 * new version's widgets. On 11.15.0 (POC, 2026-10-22) 580 of 580 passed.
 *
 * `server.deps.inline` makes Vitest run the Mendix install's widget code and the checkout's
 * deployment widget modules through Vite's resolver instead of handing them to Node: without it
 * the install's files (under a `node_modules` folder) are externalized, Node resolves their
 * `react` import from the install's own node_modules, and every hook fails on a second React.
 *
 * Two internal chunks of the Mendix client the S2 environment initialises (`setSystemTexts`,
 * `startupLocalization`) have hashed file names that change with every release (11.12.2:
 * BVREe3yJ / CUBAEwgG; 11.15.0: DJyBlznO / BjsNiRLn). They are found by content here and
 * aliased as `mendix-internal/system-texts` and `mendix-internal/localization`.
 *
 * `missingCheckoutWidgets` (vite.config.ts) stands in for a pluggable widget this app's build
 * does not have, so a test file that never renders it still loads.
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, mergeConfig } from "vitest/config";
import { loadConfig, toPosix } from "./src/config.ts";
import { mirrorViteBase, missingCheckoutWidgets } from "./vite.config.ts";

const cfg = loadConfig();

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Matches a module id under `dir`, whichever slash style or drive-letter case Vite reports. */
const under = (dir: string) => new RegExp(escapeRe(toPosix(dir)).replace(/\//g, "[\\\\/]"), "i");

/** The top-level chunk of the Mendix client package that defines `fn`. */
function chunkDefining(fn: string): string {
  const hits = readdirSync(cfg.mendixPackage)
    .filter((f) => /^[A-Za-z0-9_-]{8}\.js$/.test(f))
    .filter((f) => readFileSync(resolve(cfg.mendixPackage, f), "utf8").includes(`function ${fn}(`));
  if (hits.length !== 1) throw new Error(`vitest.config: expected one chunk defining ${fn} in ${cfg.mendixPackage}, found ${hits.length} (${hits.join(", ")})`);
  return toPosix(resolve(cfg.mendixPackage, hits[0]!));
}

export default mergeConfig(
  mirrorViteBase(cfg),
  defineConfig({
    plugins: [missingCheckoutWidgets(cfg), react()],
    resolve: {
      alias: [
        { find: /^mendix-internal\/system-texts$/, replacement: chunkDefining("setSystemTexts") },
        { find: /^mendix-internal\/localization$/, replacement: chunkDefining("startupLocalization") },
      ],
    },
    test: {
      environment: "jsdom",
      setupFiles: ["test/golden/setup.ts"],
      include: ["test/**/*.test.{ts,tsx}"],
      exclude: ["test/**/*.browser.test.{ts,tsx}"],
      // A golden that renders a real widget pays for its file's first render; 5 s was too tight
      // under a parallel run in Titan Time. A hung test still fails.
      testTimeout: 20_000,
      server: {
        deps: {
          inline: [under(cfg.mendixPackage), under(cfg.checkout)],
        },
      },
    },
  }),
);
