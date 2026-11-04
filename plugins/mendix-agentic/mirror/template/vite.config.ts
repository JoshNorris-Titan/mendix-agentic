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
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, searchForWorkspaceRoot, type Plugin, type PluginOption, type UserConfig } from "vite";
import { browserSettings, loadConfig, toPosix, type MirrorConfig } from "./src/config.ts";
import { loadWidgetVersions } from "./translator/port/mpk.ts";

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

/**
 * Two hashed chunks of the Mendix client that the composite widgets need (src/components/composites/
 * values.ts): the attribute-id registry and the sorting registry. An older mirror imported them by
 * their 11.12.2 file names (`mendix/BwrSXnTK`, `mendix/BF3BoJAt`), which every Mendix release renames
 * (11.15.0: `pbXk9a2G`, `CH38fxZ8`). The starter finds them the way the client itself does: from
 * the imports at the top of `AttributeMetaDataProperty.js`, which names both by what they export.
 */
export function mendixInternalChunks(mendixPackage: string): { attributeIds: string; sorting: string } {
  const src = readFileSync(resolve(mendixPackage, "AttributeMetaDataProperty.js"), "utf8").slice(0, 4000);
  const ids = /import\{[^}]*ensureAttributeId[^}]*\}from"\.\/([A-Za-z0-9_-]+)\.js"/.exec(src)?.[1];
  const sorting = /import\{[^}]*registerSortingAttribute[^}]*\}from"\.\/([A-Za-z0-9_-]+)\.js"/.exec(src)?.[1];
  if (!ids || !sorting) throw new Error(`cannot find the attribute-id and sorting chunks in ${mendixPackage}/AttributeMetaDataProperty.js (has this Mendix version moved them?)`);
  return { attributeIds: resolve(mendixPackage, `${ids}.js`), sorting: resolve(mendixPackage, `${sorting}.js`) };
}

/** The top-level chunk of the Mendix client package that defines `fn` (its file name changes every release). */
export function chunkDefining(mendixPackage: string, fn: string): string {
  const hits = readdirSync(mendixPackage)
    .filter((f) => /^[A-Za-z0-9_-]{8}\.js$/.test(f))
    .filter((f) => readFileSync(resolve(mendixPackage, f), "utf8").includes(`function ${fn}(`));
  if (hits.length !== 1) throw new Error(`vite.config: expected one chunk defining ${fn} in ${mendixPackage}, found ${hits.length} (${hits.join(", ")})`);
  return toPosix(resolve(mendixPackage, hits[0]!));
}

/** JavaScript's reserved words: never a name for a generated `export const`. */
const RESERVED = new Set(
  ("break case catch class const continue debugger default delete do else enum export extends false finally for function if " +
    "import in instanceof new null return super switch this throw true try typeof var void while with yield let static " +
    "implements interface package private protected public await").split(" "),
);

/** The alias for the chunk defining `fn`, or none (with a warning) when this release has no single such chunk. */
function optionalChunkAlias(find: RegExp, mendixPackage: string, fn: string): Array<{ find: RegExp; replacement: string }> {
  try {
    return [{ find, replacement: chunkDefining(mendixPackage, fn) }];
  } catch (err) {
    console.warn(`mirror: ${err instanceof Error ? err.message : String(err)}; imports of ${find.source} will fail`);
    return [];
  }
}

/** Shared resolution/serving config. Used by `vite`. */
export function mirrorViteBase(cfg: MirrorConfig = loadConfig()): UserConfig {
  // Node code the dev server and Vitest load (plugins, the role list in src/context.ts) reads the same
  // settings the browser gets through the define below (src/model/mendix-version.ts → MIRROR_SETTINGS).
  const settings = browserSettings(cfg, loadWidgetVersions(cfg.checkout));
  (globalThis as { __MIRROR_SETTINGS__?: unknown }).__MIRROR_SETTINGS__ = settings;
  const mendixPackage = toPosix(cfg.mendixPackage);
  const chunks = mendixInternalChunks(cfg.mendixPackage);
  return {
    root: cfg.uiRoot,
    resolve: {
      alias: [
        { find: /^mendix-internal\/attribute-ids$/, replacement: toPosix(chunks.attributeIds) },
        { find: /^mendix-internal\/sorting$/, replacement: toPosix(chunks.sorting) },
        // Two more hashed chunks the widget environment initialises (`setSystemTexts`, `startupLocalization`;
        // 11.12.2: BVREe3yJ / CUBAEwgG, 11.15.0: DJyBlznO / BjsNiRLn), found by content.
        // Only the widget tests and a test page import these, so a release that moves them must not stop
        // the dev server or `shot`: when one can't be found its alias is left out and only its importer fails.
        ...optionalChunkAlias(/^mendix-internal\/system-texts$/, cfg.mendixPackage, "setSystemTexts"),
        ...optionalChunkAlias(/^mendix-internal\/localization$/, cfg.mendixPackage, "startupLocalization"),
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
      // The client's own chunks, by either name, are never pre-bundled: a pre-bundled copy is a second
      // instance whose registries the client's widgets never see (a Gallery filter then fails with "not a
      // valid attribute id"; seen on 11.12.2 through `mendix-internal/*`, SPB-126).
      exclude: ["mendix", "mendix-internal/attribute-ids", "mendix-internal/sorting", "mendix-internal/system-texts", "mendix-internal/localization"],
    },
    define: {
      // Mendix's client chunks read process.env.NODE_ENV at module top level.
      "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV ?? "development"),
      // The project's settings browser code may read (src/model/mendix-version.ts → MIRROR_SETTINGS).
      __MIRROR_SETTINGS__: JSON.stringify(settings),
    },
  };
}

/** `%MIRROR_TITLE%` in index.html becomes the app's name (`.claude/mendix-project.json` → name). */
export function appTitle(cfg: MirrorConfig): Plugin {
  const title = cfg.instance.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return { name: "mirror-app-title", transformIndexHtml: (html) => html.replaceAll("%MIRROR_TITLE%", title) };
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

/**
 * A pluggable widget the mirror's library imports from the checkout's build
 * (`@checkout/deployment/web/widgets/…`: Datagrid and its filters, Gallery, Combobox) but THIS app's
 * build does not have: Studio Pro only compiles the widgets a project uses, so a new app usually
 * lacks most of them (a new app on 11.15 had no number filter and no gallery, 2026-10-22), while an
 * older, larger app may have every one. Instead of failing the whole dev server on an import, the module resolves to a
 * stand-in whose every export renders an Unmodelled marker naming the missing file, so a page that
 * really uses the widget fails `shot` loudly and every other page renders. Added for the starter.
 */
export function missingCheckoutWidgets(cfg: MirrorConfig): Plugin {
  const PREFIX = "\0mirror-missing-widget:";
  return {
    name: "mirror:missing-checkout-widgets",
    enforce: "pre",
    resolveId(id) {
      // Vite's alias runs before any plugin, so the id usually arrives as the checkout's absolute path.
      const checkout = `${toPosix(cfg.checkout)}/`;
      const posix = toPosix(id);
      const rel = posix.startsWith("@checkout/")
        ? posix.slice("@checkout/".length)
        : posix.toLowerCase().startsWith(checkout.toLowerCase())
          ? posix.slice(checkout.length)
          : undefined;
      if (!rel?.startsWith("deployment/web/widgets/") || existsSync(resolve(cfg.checkout, rel))) return null;
      return PREFIX + rel;
    },
    load(id) {
      if (!id.startsWith(PREFIX)) return null;
      const rel = id.slice(PREFIX.length);
      const name = JSON.stringify(rel.split("/").pop() ?? rel);
      const base = (rel.split("/").pop() ?? "").replace(/\.[^.]+$/, "");
      // A plain identifier that clashes with nothing in the stand-in and is not a reserved word.
      const taken = new Set(["Missing", "Gallery", "createElement", "Unmodelled", "default"]);
      const exportName = /^[A-Za-z_$][\w$]*$/.test(base) && !taken.has(base) && !RESERVED.has(base) ? base : undefined;
      return [
        `import { createElement } from "react";`,
        `import { Unmodelled } from "/src/components/Unmodelled.tsx";`,
        `const Missing = (props) => createElement(Unmodelled, { type: "not in this app's build: " + ${JSON.stringify(rel)}, name: props?.name ?? ${name} });`,
        `Missing.__missingWidget = ${JSON.stringify(rel)};`,
        "export default Missing;",
        "export const Gallery = Missing;",
        // The widget's own named export (`ProgressBar.mjs` → `ProgressBar`), which a golden imports.
        ...(exportName ? [`export const ${exportName} = Missing;`] : []),
      ].join("\n");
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
  const base = mirrorViteBase(cfg);
  return {
    ...base,
    ...(cacheDir ? { cacheDir } : {}),
    plugins: [appTitle(cfg), missingCheckoutWidgets(cfg), react(), ...(cacheDir ? [removeCacheOnClose(cacheDir)] : []), ...(await loadSegmentPlugins(cfg.uiRoot))],
    server: {
      ...base.server,
      host: "127.0.0.1",
    },
  };
});
