/**
 * Vite config for the mirror. `vitest.config.ts` builds on `mirrorViteBase()`.
 *
 * Why each setting exists:
 * - `resolve.alias.mendix` → the Mendix install's real client package, so `mendix/widgets/web/X`
 *   and the pluggable widgets' `mendix/filters/builders` load the real code. (The `mendix` npm
 *   package in node_modules is typings only and throws if it is ever loaded at runtime — a canary.)
 * - `resolve.alias["@checkout"]` → the checkout (honours `MIRROR_CHECKOUT`), e.g.
 *   `@checkout/deployment/web/widgets/com/mendix/widget/custom/badge/Badge.mjs`.
 * - `resolve.dedupe` → the widgets live outside this repo and would otherwise resolve `react`,
 *   `react-dom` and `big.js` from the install's own node_modules: a second React, and hooks fail.
 * - `server.fs.allow` → the dev server may serve (via `/@fs/` and imports) the mirror repo, the
 *   parts of the checkout the pages actually read — `deployment/web` (widgets, `index.js?raw`,
 *   the compiled pages), `themesource` (design-properties.json) and the ONE file of
 *   `deployment/model` the runtime imports, `metadata.json` — and the install's `mendix` package.
 *   Nothing else of the checkout: not the `.mpr`, not `mprcontents/`, not `.git/`, and above all
 *   not `deployment/model/config.json`, which holds the local runtime's credentials.
 * - `server.fs.deny` → the same, as deny globs that win over any allow (Vite's own defaults kept):
 *   a workspace root found above ui/ could otherwise re-allow the whole checkout (MIRROR_FS_DENY).
 * - `optimizeDeps` → `mendix` is served as the ESM it already is (never pre-bundled with a
 *   private React); the shared deps are pre-bundled once so every importer gets the same copy.
 *
 * - `cacheDir` (dev server only) → every dev server gets its OWN dependency-optimizer cache under
 *   node_modules/.vite/mirror-servers/<pid>-<id>/, removed when the server closes. Vite's default
 *   cache (node_modules/.vite) is shared by every server in every process, with no locking, and its
 *   metadata is keyed by a hash of the config — which includes the `@checkout` alias. Servers on
 *   different checkouts (the real one, a test's MIRROR_CHECKOUT temp copy) therefore each find the
 *   other's metadata, "re-optimize because vite config has changed", and delete and rewrite
 *   node_modules/.vite/deps while the other server is serving pages from it: those pages get
 *   504 "Outdated Optimize Dep" and never load, or reload mid-run. Seen 2026-09-12 in the full
 *   suite (S0 spike, S0 shell, S2 textarea page) while S1's hot-swap server ran concurrently.
 *   Leftovers of killed processes are pruned when the next server starts.
 *
 * Segment plugins: a segment that needs dev-server behaviour (S1's stylesheet serving and
 * hot-swap, S5's provenance endpoint, S7's dev-start staleness check) owns ONE file below and
 * default-exports a Vite plugin (or an array of plugins). The file is loaded only if it exists,
 * only for `vite` dev/build (never inside Vitest), and is imported by plain Node — so write it
 * in erasable-only TypeScript (or .mjs) and import local files with explicit extensions.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, searchForWorkspaceRoot, type Plugin, type PluginOption, type UserConfig } from "vite";
import { loadConfig, toPosix, type MirrorConfig } from "./src/config.ts";

/** Segment-owned dev-server plugins, loaded when present. Owner in the comment. */
export const SEGMENT_PLUGINS: readonly string[] = [
  "theme/vite-plugin.ts", // S1 — stylesheet pipeline: serve widgets.css + compiled theme, fonts, Inter, watch
  "src/app/vite-plugin.ts", // S5 — provenance banner data (checkout, HEAD, CSS times, css:verify)
  "translator/patch/vite-plugin.ts", // S7 — dev-start staleness check
];

/**
 * Files the dev server must never serve, whatever `fs.allow` says (deny wins in Vite). Vite's own
 * defaults first — setting `deny` replaces them — then the Mendix checkout's private parts. Globs
 * without a slash match a file name anywhere (Vite prefixes them with `**` + `/`).
 */
export const MIRROR_FS_DENY: readonly string[] = [
  // Vite 8's defaults
  ".env",
  ".env.*",
  "*.{crt,pem,key,p12,pfx,cer,der}",
  ".npmrc",
  ".yarnrc.yml",
  "**/.git/**",
  // the model and its repo (the folders themselves too, not only what is in them)
  "*.mpr",
  "*.mpr.lock",
  "**/mprcontents",
  "**/mprcontents/**",
  "**/.git",
  // the build's runtime folder: credentials (config.json), certificates, the model, microflows —
  // everything except metadata.json, which src/data/runtime.ts imports
  "**/deployment/model/!(metadata.json)",
  "**/deployment/model/*/**",
];

/** The checkout paths the pages read through Vite (see the header); nothing else of it is allowed. */
export function checkoutAllow(cfg: MirrorConfig): string[] {
  return [resolve(cfg.checkout, "deployment", "web"), resolve(cfg.checkout, "themesource"), resolve(cfg.checkout, "deployment", "model", "metadata.json")];
}

/** Shared resolution/serving config. Used by both `vite` and Vitest. */
export function mirrorViteBase(cfg: MirrorConfig = loadConfig()): UserConfig {
  const mendixPackage = toPosix(cfg.mendixPackage);
  return {
    root: cfg.uiRoot,
    resolve: {
      alias: [
        { find: /^mendix(?=\/|$)/, replacement: mendixPackage },
        { find: /^@checkout(?=\/|$)/, replacement: toPosix(cfg.checkout) },
      ],
      dedupe: ["react", "react-dom", "big.js"],
    },
    server: {
      fs: {
        strict: true,
        allow: [searchForWorkspaceRoot(cfg.uiRoot), ...checkoutAllow(cfg), cfg.mendixPackage],
        deny: [...MIRROR_FS_DENY],
      },
    },
    optimizeDeps: {
      include: [
        "react",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "react-dom",
        "react-dom/client",
        "big.js",
      ],
      exclude: ["mendix"],
    },
    define: {
      // Mendix's client chunks read process.env.NODE_ENV at module top level.
      "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV ?? "development"),
    },
  };
}

/** Where each dev server's private optimizer cache lives. */
export function serverCacheRoot(uiRoot: string): string {
  return resolve(uiRoot, "node_modules", ".vite", "mirror-servers");
}

function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Removes caches left by dev servers whose process is gone (a killed `npm run dev`, a crashed test). */
export function pruneDeadServerCaches(root: string): void {
  if (!existsSync(root)) return;
  for (const name of readdirSync(root)) {
    const pid = Number(name.split("-")[0]);
    if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid || processIsAlive(pid)) continue;
    rmSync(join(root, name), { recursive: true, force: true, maxRetries: 3 });
  }
}

/** A fresh, private optimizer cache for one dev server: <root>/<pid>-<random>. */
export function newServerCacheDir(uiRoot: string): string {
  const root = serverCacheRoot(uiRoot);
  mkdirSync(root, { recursive: true });
  pruneDeadServerCaches(root);
  return mkdtempSync(join(root, `${process.pid}-`));
}

/** Deletes the server's private cache once the server has closed. */
function removeCacheOnClose(dir: string): Plugin {
  return {
    name: "mirror:server-cache",
    apply: "serve",
    configureServer(server) {
      const close = server.close.bind(server);
      server.close = async () => {
        try {
          await close();
        } finally {
          rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
        }
      };
    },
  };
}

async function loadSegmentPlugins(uiRoot: string): Promise<PluginOption[]> {
  const plugins: PluginOption[] = [];
  for (const rel of SEGMENT_PLUGINS) {
    const abs = resolve(uiRoot, rel);
    if (!existsSync(abs)) continue;
    const mod = (await import(pathToFileURL(abs).href)) as { default?: PluginOption };
    if (!mod.default) throw new Error(`${rel} must default-export a Vite plugin`);
    plugins.push(mod.default);
  }
  return plugins;
}

export default defineConfig(async ({ command }) => {
  const cfg = loadConfig();
  const cacheDir = command === "serve" ? newServerCacheDir(cfg.uiRoot) : undefined;
  return {
    ...mirrorViteBase(cfg),
    ...(cacheDir ? { cacheDir } : {}),
    plugins: [react(), ...(cacheDir ? [removeCacheOnClose(cacheDir)] : []), ...(await loadSegmentPlugins(cfg.uiRoot))],
    server: {
      ...mirrorViteBase(cfg).server,
      host: "127.0.0.1",
    },
  };
});
