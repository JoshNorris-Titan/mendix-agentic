/**
 * Provenance — what the mirror is showing, and how current it is. Served by the dev server at
 * /@mirror-app/provenance.json (./vite-plugin.ts) for the shell's banner, and recorded in every
 * shot manifest. NODE ONLY; erasable-only TypeScript with explicit `.ts` imports (the dev-server
 * plugin imports it with plain Node).
 *
 *   checkout     the checkout in use (MIRROR_CHECKOUT when set), the configured one, the instance
 *   head         `git -C <checkout> rev-parse HEAD` (read-only); null when the checkout is not a git
 *                work tree of its own (a temporary copy)
 *   compiledCss  Studio Pro's theme-cache/web/theme.compiled.css — when Studio Pro last compiled
 *   cssVerify    theme/verify.ts: PASS / FAIL / CHANGED (the SCSS files edited since that compile) / ERROR
 *   gates        the role-gate table's build-staleness (src/data/gates-build.ts): compiled pages or
 *                layouts that changed, appeared or disappeared since fixtures/data/gates.json was built
 *   stale        (S7) the compiled pages vs the fixtures, per widget, and which side is older
 *                (translator/patch/stale.ts; cached until a compiled page or fixture changes)
 *   mendix       the Mendix version check (src/config.ts → checkMendixVersions): project, install
 *                and build must all be the pinned version; a mismatch shows in the banner
 *
 * WHAT A POLL COSTS. The shell asks for this every five seconds for as long as the dev server is
 * up, so nothing in here may be expensive. `head` is the one thing that was — three `git`
 * processes, 296 ms of a 320 ms poll — and it is cached against a stat of `.git` (see
 * `readHeadCached`). Everything else is stats and a cached css:verify: ~55 ms a poll, measured.
 * Keep it that way; anything new here that shells out or walks a tree needs its own cache first.
 *
 * css:verify compiles the theme (about a second), so its result is cached per fingerprint of the
 * theme's SCSS mtimes and Studio Pro's compiled file; an edit makes the next request re-run it.
 * Two runs may overlap (a new fingerprint while the last run is still compiling, or a test's own
 * verifyCss beside the banner's): each compiles into a folder of its own (theme/sass.ts →
 * cacheDirFor, one per call), so neither can delete the other's output mid-compile.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { checkMendixVersions, type MendixVersionCheck, type MirrorConfig } from "../config.ts";
import { gateTableStaleness } from "../data/gates-build.ts";
import type { GateTable } from "../data/gates.ts";
import { MIRRORED_PAGES } from "../pages/registry.ts";
import { listThemeScss } from "../../theme/sources.ts";
import { STUDIO_PRO_COMPILED_CSS } from "../../theme/sass.ts";
import { verifyCss, type CssVerifyResult } from "../../theme/verify.ts";
import { cachedStale, type StalePage } from "../../translator/patch/stale.ts";

export interface GitHead {
  /** Full commit id, or null when the checkout is not a git work tree of its own. */
  sha: string | null;
  branch: string | null;
  /** Why `sha` is null. */
  note?: string;
}

export interface Provenance {
  schema: 1;
  generatedAt: string;
  checkout: { path: string; overridden: boolean; configured: string; overrideEnv: string; instance: string };
  head: GitHead;
  compiledCss: { path: string; mtime: string } | null;
  cssVerify: {
    status: CssVerifyResult["status"];
    message: string;
    changed: Array<{ path: string; mtime: string }>;
    /** PASS with inputs newer than Studio Pro's compile that leave the output unchanged. */
    touched: Array<{ path: string; mtime: string }>;
    scssChecked: number;
    checkedAt: string;
  };
  gates: {
    staleness: string;
    builtAt: string;
    builtFrom: string;
    newestCompiled: string;
    stale: boolean;
    changed: string[];
    added: string[];
    removed: string[];
  };
  /** S7: compiled pages vs fixtures (translator/patch/stale.ts). */
  stale: { inSync: boolean; pages: StalePage[]; error?: string };
  /** The Mendix version check (project, install, build vs .claude/mendix-project.json). */
  mendix: MendixVersionCheck;
  pages: Array<{ name: string; title: string; layout: string; kind: string }>;
}

function staleness(cfg: MirrorConfig): Provenance["stale"] {
  try {
    const r = cachedStale(cfg);
    return { inSync: r.inSync, pages: r.pages };
  } catch (e) {
    return { inSync: false, pages: [], error: e instanceof Error ? e.message : String(e) };
  }
}

const norm = (p: string) => resolve(p).toLowerCase();

/** Runs git read-only; returns trimmed stdout or null on failure. */
function git(cwd: string, args: string[]): string | null {
  try {
    return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/** True when `dir` is the top level of its own git work tree (not merely inside some other repo). */
export function isGitTopLevel(dir: string): boolean {
  const top = git(dir, ["rev-parse", "--show-toplevel"]);
  return top !== null && norm(top) === norm(dir);
}

/** HEAD of the checkout, read-only. Three `git` processes; ./provenance.ts caches it for the banner. */
export function readHead(checkout: string): GitHead {
  if (!isGitTopLevel(checkout)) {
    return { sha: null, branch: null, note: "not a git work tree of its own (a temporary copy?)" };
  }
  const sha = git(checkout, ["rev-parse", "HEAD"]);
  const branch = git(checkout, ["rev-parse", "--abbrev-ref", "HEAD"]);
  return sha ? { sha, branch } : { sha: null, branch: null, note: "git rev-parse HEAD failed" };
}

/**
 * THE BANNER'S HEAD, CACHED. `readHead` spawns three `git` processes and measured **296 ms of the
 * 320 ms** a whole `computeProvenance` took on this host — 92% of a poll the shell repeats every
 * five seconds, forever, competing with the Sass compile that IS the design loop. Nothing else in
 * the provenance is expensive enough to be worth caching (listThemeScss 19 ms, gateTableStaleness
 * 12 ms, cachedStale 10 ms, checkMendixVersions 4 ms, cachedVerify 19 ms on a hit), so everything
 * else stays live and the banner still reacts to an SCSS edit or an F5 on the very next poll.
 *
 * Validity is a cheap stat of the files git writes when HEAD moves — `.git/HEAD` (a branch switch),
 * `.git/logs/HEAD` (every commit, checkout, reset and merge), `.git/refs/heads` and
 * `.git/packed-refs` — so a commit from Studio Pro shows up within one poll, not within the TTL.
 * The TTL is the backstop for whatever that misses (a repo with the reflog off, a `.git` file
 * pointing elsewhere): one minute, which is short against how often HEAD moves here and long
 * against how often the banner asks.
 *
 * Deliberately NOT used by `writeReference` or the shot manifests: what they record must be what
 * git said, at that moment, with no cache in front of it.
 */
const HEAD_TTL_MS = 60_000;

const headCache = new Map<string, { at: number; stamp: string; head: GitHead }>();

/** Cheap signal that the checkout's git state moved. Stats only — no process. */
function gitStamp(checkout: string): string {
  return [".git", ".git/HEAD", ".git/logs/HEAD", ".git/refs/heads", ".git/packed-refs"]
    .map((rel) => {
      try {
        const st = statSync(resolve(checkout, rel));
        return `${st.size}:${st.mtimeMs}`;
      } catch {
        return "-";
      }
    })
    .join("|");
}

export function readHeadCached(checkout: string): GitHead {
  const stamp = gitStamp(checkout);
  const hit = headCache.get(checkout);
  if (hit && hit.stamp === stamp && Date.now() - hit.at < HEAD_TTL_MS) return hit.head;
  const head = readHead(checkout);
  headCache.set(checkout, { at: Date.now(), stamp, head });
  return head;
}

/**
 * The file's content at HEAD, read-only (`git -C <repo> show HEAD:<rel>`). `repo` must be a git
 * top level; `rel` is relative to it. Returns null when the file is not in HEAD.
 */
export function readAtHead(repo: string, rel: string): string | null {
  if (!isGitTopLevel(repo)) throw new Error(`${repo} is not a git work tree of its own`);
  try {
    return execFileSync("git", ["-C", repo, "show", `HEAD:${rel.split("\\").join("/")}`], {
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return null;
  }
}

function themeFingerprint(cfg: MirrorConfig): string {
  const files = listThemeScss(cfg.checkout);
  let newest = 0;
  for (const f of files) newest = Math.max(newest, f.mtimeMs);
  let compiled = "missing";
  try {
    compiled = String(statSync(resolve(cfg.checkout, ...STUDIO_PRO_COMPILED_CSS)).mtimeMs);
  } catch {
    // stays "missing"
  }
  return `${cfg.checkout}|${files.length}|${newest}|${compiled}`;
}

const verifyCache = new Map<string, { fingerprint: string; at: string; result: Promise<CssVerifyResult> }>();

/** css:verify for the checkout, re-run only when the theme's SCSS or Studio Pro's compile changed. */
export function cachedVerify(cfg: MirrorConfig): { at: string; result: Promise<CssVerifyResult> } {
  const fingerprint = themeFingerprint(cfg);
  const hit = verifyCache.get(cfg.checkout);
  if (hit && hit.fingerprint === fingerprint) return hit;
  const entry = { fingerprint, at: new Date().toISOString(), result: verifyCss(cfg) };
  verifyCache.set(cfg.checkout, entry);
  return entry;
}

/** Reads fixtures/data/gates.json from the mirror repo (plain fs: no JSON import in plain Node). */
export function readGateTable(cfg: MirrorConfig): GateTable {
  return JSON.parse(readFileSync(resolve(cfg.uiRoot, "fixtures", "data", "gates.json"), "utf8")) as GateTable;
}

export async function computeProvenance(cfg: MirrorConfig): Promise<Provenance> {
  const verify = cachedVerify(cfg);
  const v = await verify.result;
  const table = readGateTable(cfg);
  const st = gateTableStaleness(table, cfg.checkout);
  return {
    schema: 1,
    generatedAt: new Date().toISOString(),
    checkout: {
      path: cfg.checkout,
      overridden: cfg.checkoutOverridden,
      configured: cfg.realCheckout,
      overrideEnv: cfg.checkoutOverrideEnv,
      instance: cfg.instance,
    },
    head: readHeadCached(cfg.checkout),
    compiledCss: v.compiledCss ? { path: v.compiledCss.path, mtime: v.compiledCss.mtime } : null,
    cssVerify: {
      status: v.status,
      message: v.message,
      changed: v.changed.map((c) => ({ path: c.path, mtime: c.mtime })),
      touched: (v.touched ?? []).map((c) => ({ path: c.path, mtime: c.mtime })),
      scssChecked: v.scssChecked,
      checkedAt: verify.at,
    },
    gates: {
      staleness: table.staleness,
      builtAt: table.builtFrom.builtAt,
      builtFrom: table.builtFrom.checkout,
      newestCompiled: table.builtFrom.newestMtime,
      // The table records mtimes of the checkout it was built from; against another checkout
      // (a copy with preserved mtimes) the comparison still holds file by file.
      stale: st.stale,
      changed: st.changed,
      added: st.added,
      removed: st.removed,
    },
    stale: staleness(cfg),
    mendix: checkMendixVersions(cfg),
    pages: MIRRORED_PAGES.map((p) => ({ name: p.name, title: p.title, layout: p.layout, kind: p.kind })),
  };
}
