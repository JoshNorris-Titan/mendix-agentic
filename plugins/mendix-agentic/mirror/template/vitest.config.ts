/**
 * Vitest config for the widget golden tests (`npm test`): the shared Vite base (aliases, dedupe,
 * fs.allow) plus jsdom. It covers what the suite ships: `test/golden/` (the harness that renders
 * a mirror component and the REAL Mendix widget from the install side by side and compares their
 * DOM) and `test/S2/` (the core
 * widget contract: inputs, buttons, data view, list view, tab container, texts). Tests of an app's
 * own pages and fixtures are that app's, not the suite's.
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
 * `startupLocalization`) are aliased as `mendix-internal/system-texts` and
 * `mendix-internal/localization` by vite.config.ts (found by content), for the dev server and the
 * tests alike.
 *
 * Projects (SPB-164): three are the suite's. `unit` is every `*.test.ts(x)` except
 * `*.browser.test.*`; `browser` is every `*.browser.test.*` (each starts a dev server and drives
 * Chromium, three files at a time) except the ones in SERIAL_BROWSER; `browser-serial` runs those
 * one at a time (the hot swap edits a stylesheet the others would see). Which files run at which
 * size is `test/suite/sizes.json` and `test/sizes.json`, read by `scripts/verify.mjs`. An app adds
 * other groups in `test/app-projects.ts` → APP_TEST_PROJECTS, the app's file; a group there named
 * like one of the suite's is left out, so an app that defined its own browser groups before the
 * suite shipped them keeps working.
 *
 * `missingCheckoutWidgets` (vite.config.ts) stands in for a pluggable widget this app's build
 * does not have, so a test file that never renders it still loads.
 */
import react from "@vitejs/plugin-react";
import { defineConfig, mergeConfig } from "vitest/config";
import { loadConfig, toPosix } from "./src/config.ts";
import { mirrorViteBase, missingCheckoutWidgets } from "./vite.config.ts";
import { APP_TEST_PROJECTS } from "./test/app-projects.ts";

const cfg = loadConfig();

/** Browser tests that must run alone. */
export const SERIAL_BROWSER = ["test/suite/S1/hot-swap.browser.test.ts"];
const SUITE_GROUPS = new Set(["unit", "browser", "browser-serial"]);
const groupName = (n: string | { label: string } | undefined) => (typeof n === "string" ? n : (n?.label ?? ""));

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Matches a module id under `dir`, whichever slash style or drive-letter case Vite reports. */
const under = (dir: string) => new RegExp(escapeRe(toPosix(dir)).replace(/\//g, "[\\\\/]"), "i");

export default mergeConfig(
  mirrorViteBase(cfg),
  defineConfig({
    plugins: [missingCheckoutWidgets(cfg), react()],
    test: {
      environment: "jsdom",
      setupFiles: ["test/golden/setup.ts"],
      server: {
        deps: {
          inline: [under(cfg.mendixPackage), under(cfg.checkout)],
        },
      },
      projects: [
        {
          extends: true,
          test: {
            name: "unit",
            include: ["test/**/*.test.{ts,tsx}"],
            exclude: ["test/**/*.browser.test.{ts,tsx}"],
            // A golden that renders a real widget pays for its file's first render; 5 s was too tight
            // under a parallel run (measured on 11.12.2). A hung test still fails.
            testTimeout: 20_000,
            sequence: { groupOrder: 0 },
          },
        },
        {
          extends: true,
          test: {
            name: "browser",
            include: ["test/**/*.browser.test.{ts,tsx}"],
            exclude: SERIAL_BROWSER,
            fileParallelism: true,
            maxWorkers: 3,
            sequence: { groupOrder: 1 },
          },
        },
        {
          extends: true,
          test: { name: "browser-serial", include: SERIAL_BROWSER, fileParallelism: false, sequence: { groupOrder: 2 } },
        },
        ...APP_TEST_PROJECTS.filter((p) => !SUITE_GROUPS.has(groupName(p.test?.name))).map((p) => ({ extends: true as const, ...p })),
      ],
    },
  }),
);
