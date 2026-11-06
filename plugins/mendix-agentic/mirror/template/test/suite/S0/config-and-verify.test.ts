// @vitest-environment node
/**
 * The config loader (src/config.ts: the workspace's .claude/mendix-project.json, the MIRROR_CHECKOUT and
 * MIRROR_MENDIX_INSTALL overrides, the Mendix version check) and the write and delete guards
 * (assertNotRealCheckout, writeInCopy, removeCopy, and the write paths of `seed --out`, MIRROR_SHOTS_DIR and
 * MIRROR_REFERENCE_DIR). The check runner (`scripts/verify.mjs`) is tested in test/suite/verify/.
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S0/config-and-verify.test.ts, with the
 * write-path half of WebCoQuote's test/S0/instance-and-write-guards.test.ts. (That file's port-client half,
 * the app proof, is already the suite's test/suite/P2/run.test.ts; its instance-proof half is WebCoQuote's own
 * src/instance-proof.ts and stays there.)
 *
 * What it picks from the app it runs in: the expectations come from the app's own project file, never from
 * this machine's paths; the real checkout is only ever NAMED (nothing here writes or deletes outside this
 * test's own temp folders). A sibling folder of the real checkout that holds a .mpr (another checkout of the
 * app, as Titan Time's main2 / main3 were) is checked when there is one; the 8.3 short-name cases run only
 * where the volume has short names; the Mendix version check is NOT RUN on an app never built. The fetch-only parts (fixtures/pull-model.mjs) are read, never run.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { assertRemovableTemp, removeCopy, writeInCopy } from "../../../src/app/checkout-copy.ts";
import { referenceRoot, REFERENCE_DIR_ENV } from "../../../src/app/reference.ts";
import { shotRoot, SHOTS_DIR_ENV } from "../../../src/app/shot-core.ts";
import { assertNotRealCheckout, canonicalPath, checkMendixVersions, isInside, loadConfig, mendixCheckoutOf, UI_ROOT, type ProjectFile } from "../../../src/config.ts";
import { runSeed } from "../../../translator/cli.ts";
import { NO_BUILD } from "../S4/build.ts";
import { notHere } from "../support/not-here.ts";

/**
 * The project file itself: the expectations below come from it, not from this machine's paths. The checkout
 * is relative to the workspace; the install defaults to `C:\Program Files\Mendix\<version>`.
 */
const WORKSPACE = resolve(UI_ROOT, "..");
const PROJECT = JSON.parse(readFileSync(resolve(WORKSPACE, ".claude", "mendix-project.json"), "utf8")) as ProjectFile;
const FILE = {
  checkout: resolve(WORKSPACE, PROJECT.checkout),
  instance: PROJECT.name,
  mcpPort: PROJECT.mcpPort,
  mendixVersion: PROJECT.studioProVersion,
  mendixInstall: PROJECT.mirror?.mendixInstall ?? join("C:\\Program Files\\Mendix", PROJECT.studioProVersion),
  mendixInstallOverrideEnv: "MIRROR_MENDIX_INSTALL",
};

/** The 8.3 short form of an existing path (Windows), or null when the volume has short names off. */
function shortName(p: string): string | null {
  if (process.platform !== "win32") return null;
  const r = spawnSync("cmd", ["/d", "/c", `for %I in ("${p}") do @echo %~sI`], { encoding: "utf8", windowsVerbatimArguments: true });
  const s = r.stdout.trim();
  return s && s.toLowerCase() !== p.toLowerCase() && existsSync(s) ? s : null;
}

describe(".claude/mendix-project.json + src/config.ts", () => {
  const tmp = mkdtempSync(join(tmpdir(), "mirror-s0-config-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it("names the configured checkout, its instance and the pinned install (as mendix-project.json says)", () => {
    const cfg = loadConfig({ env: {} });
    expect(cfg.realCheckout).toBe(resolve(FILE.checkout));
    expect(cfg.checkout).toBe(cfg.realCheckout);
    expect(cfg.checkoutOverridden).toBe(false);
    expect(cfg.instance).toBe(FILE.instance);
    expect(cfg.mendixVersion).toBe(FILE.mendixVersion);
    expect(cfg.mendixInstall).toBe(resolve(FILE.mendixInstall));
    expect(cfg.mendixInstallOverridden).toBe(false);
    expect(cfg.mendixPackage).toBe(resolve(FILE.mendixInstall, "modeler", "tools", "node", "node_modules", "mendix"));
    expect(cfg.uiRoot).toBe(UI_ROOT);
  });

  it("MIRROR_CHECKOUT overrides the checkout; the real one stays known", () => {
    const cfg = loadConfig({ env: { MIRROR_CHECKOUT: tmp } });
    expect(cfg.checkout).toBe(resolve(tmp));
    expect(cfg.checkoutOverridden).toBe(true);
    expect(cfg.deploymentWeb).toBe(resolve(tmp, "deployment", "web"));
    expect(cfg.realCheckout).toBe(resolve(FILE.checkout));
  });

  it("MIRROR_MENDIX_INSTALL overrides the Mendix install (client package, widgets, Sass)", () => {
    const cfg = loadConfig({ env: { MIRROR_MENDIX_INSTALL: tmp } });
    expect(cfg.mendixInstall).toBe(resolve(tmp));
    expect(cfg.mendixInstallOverridden).toBe(true);
    expect(cfg.mendixInstallOverrideEnv).toBe(FILE.mendixInstallOverrideEnv);
    expect(cfg.mendixPackage).toBe(resolve(tmp, "modeler", "tools", "node", "node_modules", "mendix"));
    expect(cfg.sassExe).toBe(resolve(tmp, "modeler", "tools", "sass", "win-x64", "dart.exe"));
    expect(() => loadConfig({ env: { MIRROR_MENDIX_INSTALL: "relative\\install" } })).toThrow(/absolute/);
    expect(() => loadConfig({ env: { MIRROR_MENDIX_INSTALL: join(tmp, "no-install") } })).toThrow(/does not exist/);
  });

  it("rejects a relative or missing override", () => {
    expect(() => loadConfig({ env: { MIRROR_CHECKOUT: "relative\\path" } })).toThrow(/absolute/);
    expect(() => loadConfig({ env: { MIRROR_CHECKOUT: join(tmp, "does-not-exist") } })).toThrow(/does not exist/);
  });

  it("assertNotRealCheckout refuses writes inside the real checkout, case-insensitively", () => {
    const cfg = loadConfig({ env: {} });
    expect(() => assertNotRealCheckout(join(cfg.realCheckout, "theme", "web", "custom.scss"), cfg)).toThrow(/refusing/);
    expect(() => assertNotRealCheckout(cfg.realCheckout.toUpperCase(), cfg)).toThrow(/refusing/);
    expect(() => assertNotRealCheckout(join(tmp, "theme", "web", "custom.scss"), cfg)).not.toThrow();
    expect(isInside(cfg.realCheckout, `${cfg.realCheckout}2`)).toBe(false);
  });

  it("the Mendix version check agrees for the configured checkout and install, and names what differs otherwise", (ctx) => {
    // The project's and the build's versions are read from the last build: an app never built has neither.
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    const cfg = loadConfig({ env: {} });
    const ok = checkMendixVersions(cfg);
    expect(ok.ok, ok.message).toBe(true);
    const off = checkMendixVersions({ ...cfg, mendixVersion: "0.0.1" });
    expect(off.ok).toBe(false);
    expect(off.message).toMatch(/^MENDIX VERSION MISMATCH — pinned 0\.0\.1/);
    expect(checkMendixVersions({ ...cfg, checkout: tmp }).message).toMatch(/project .*unreadable/);
  });
});

/*
 * The write and delete guards (Titan Time's Gate 3 finding L4, 2026-09-13): they compared path STRINGS and
 * knew only one checkout — an 8.3 short name of the real checkout passed, a sibling checkout passed, and
 * removeCopy deleted any folder that was not under the real checkout. Nothing here writes to or deletes
 * anything but this test's own temp folders; the real checkout is only ever named.
 */
describe("write and delete guards: canonical paths, any Mendix checkout, temp folders only", () => {
  const cfg = loadConfig({ env: {} });
  const tmp = mkdtempSync(join(tmpdir(), "mirror-s0-guards-"));
  // a stand-in for another checkout of the app, or another app: a folder with a .mpr in it
  const fake = join(tmp, "fake-checkout");
  mkdirSync(join(fake, "theme", "web"), { recursive: true });
  writeFileSync(join(fake, "Fake App.mpr"), "");
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it("an 8.3 short name or a wrongly-cased form of the real checkout is the real checkout", () => {
    const short = shortName(cfg.realCheckout);
    if (short) {
      expect(canonicalPath(short)).toBe(canonicalPath(cfg.realCheckout));
      expect(isInside(cfg.realCheckout, join(short, "theme", "web", "custom.scss"))).toBe(true);
      expect(() => assertNotRealCheckout(join(short, "theme", "web", "custom.scss"), cfg)).toThrow(/refusing to write inside the real checkout/);
      // a MIRROR_CHECKOUT that is the real checkout under another name protects nothing either
      expect(() => assertNotRealCheckout(join(short, "x.scss"), loadConfig({ env: { MIRROR_CHECKOUT: short } }))).toThrow(/refusing/);
    } else {
      console.log("[S0] 8.3 short names are off on this volume — the short-name case is not exercised");
    }
    expect(canonicalPath(cfg.realCheckout.toUpperCase())).toBe(canonicalPath(cfg.realCheckout));
    expect(() => assertNotRealCheckout(join(cfg.realCheckout.toUpperCase(), "Theme", "web", "new-file-never-written.scss"), cfg)).toThrow(/refusing/);
  });

  it("any folder with a .mpr in it or above it is refused — a sibling checkout included", () => {
    expect(mendixCheckoutOf(join(fake, "theme", "web", "custom.scss"))).toBe(canonicalPath(fake));
    expect(mendixCheckoutOf(fake)).toBe(canonicalPath(fake));
    expect(mendixCheckoutOf(join(tmp, "elsewhere"))).toBeNull();
    expect(() => assertNotRealCheckout(join(fake, "theme", "web", "custom.scss"), cfg)).toThrow(/refusing to write inside a Mendix checkout/);
    // The real checkout's siblings that ARE checkouts (a .mpr in them) are refused too. A folder with no .mpr
    // is not a checkout and must not be refused — the guard is about Mendix checkouts, not about names — so
    // the case is exercised only while there is one.
    const parent = dirname(cfg.realCheckout);
    const isCheckout = (dir: string) => {
      try {
        return statSync(dir).isDirectory() && readdirSync(dir).some((f) => f.endsWith(".mpr"));
      } catch {
        return false;
      }
    };
    const siblings = readdirSync(parent)
      .map((n) => resolve(parent, n))
      .filter((d) => canonicalPath(d) !== canonicalPath(cfg.realCheckout) && isCheckout(d));
    for (const sibling of siblings) {
      expect(() => assertNotRealCheckout(join(sibling, "theme", "web", "custom.scss"), cfg), sibling).toThrow(/refusing/);
    }
    // writeInCopy's copy is the fake checkout: refused, and nothing was written
    expect(() => writeInCopy(fake, "theme/web/custom.scss", "x")).toThrow(/refusing/);
    expect(existsSync(join(fake, "theme", "web", "custom.scss"))).toBe(false);
    // and a path that leaves the copy is refused
    const copy = mkdtempSync(join(tmpdir(), "mirror-s0-copy-"));
    try {
      expect(() => writeInCopy(copy, "../escaped.txt", "x")).toThrow(/not inside the copy/);
      expect(writeInCopy(copy, "inside.txt", "x")).toBe(resolve(copy, "inside.txt"));
    } finally {
      removeCopy(copy);
    }
  });

  it("removeCopy deletes only a mirror-… folder directly under the OS temp folder, never a checkout", () => {
    // outside the temp folder (never created, never touched)
    expect(() => assertRemovableTemp(resolve(UI_ROOT, "out", "mirror-not-temp"))).toThrow(/only a "mirror-…" folder directly under the OS temp folder/);
    expect(() => assertRemovableTemp(cfg.realCheckout)).toThrow(/refusing to delete/);
    // under the temp folder but without the prefix, or nested deeper
    const other = mkdtempSync(join(tmpdir(), "other-s0-"));
    try {
      expect(() => removeCopy(other)).toThrow(/refusing to delete/);
      expect(existsSync(other)).toBe(true);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
    expect(() => removeCopy(join(tmp, "fake-checkout"))).toThrow(/refusing to delete/);
    // a mirror- temp folder that holds a .mpr is a checkout
    const withMpr = mkdtempSync(join(tmpdir(), "mirror-s0-mpr-"));
    writeFileSync(join(withMpr, "App.mpr"), "");
    try {
      expect(() => removeCopy(withMpr)).toThrow(/inside a Mendix checkout/);
      expect(existsSync(withMpr)).toBe(true);
    } finally {
      rmSync(withMpr, { recursive: true, force: true });
    }
    // the real thing: removed
    const ok = mkdtempSync(join(tmpdir(), "mirror-s0-remove-"));
    removeCopy(ok);
    expect(existsSync(ok)).toBe(false);
    // and its short name is the same folder
    const again = mkdtempSync(join(tmpdir(), "mirror-s0-remove-"));
    const short = shortName(again);
    removeCopy(short ?? again);
    expect(existsSync(again)).toBe(false);
  });
});

/** Split from WebCoQuote's test/S0/instance-and-write-guards.test.ts (SPB-172). */
describe("write paths inside the model checkout are refused (before anything is written)", () => {
  const cfg = loadConfig();
  const inside = join(cfg.realCheckout, "zz-never-written");
  const saved: Record<string, string | undefined> = {};
  afterEach(() => {
    for (const k of [SHOTS_DIR_ENV, REFERENCE_DIR_ENV]) {
      if (!(k in saved)) continue;
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k]!;
    }
  });
  const setEnv = (k: string, v: string) => {
    if (!(k in saved)) saved[k] = process.env[k];
    process.env[k] = v;
  };

  it("assertNotRealCheckout refuses the checkout and anything under it, and allows the mirror's own out/", () => {
    expect(() => assertNotRealCheckout(cfg.realCheckout, cfg)).toThrow(/refusing/);
    expect(() => assertNotRealCheckout(inside, cfg)).toThrow(/refusing/);
    expect(() => assertNotRealCheckout(join(cfg.uiRoot, "out", "x"), cfg)).not.toThrow();
  });

  it("seed --out inside the checkout throws before anything is created", async () => {
    await expect(runSeed(["--out", inside], () => undefined)).rejects.toThrow(/refusing to write inside/);
    expect(existsSync(inside)).toBe(false);
  });

  it("MIRROR_SHOTS_DIR inside the checkout is refused by shotRoot (every rmSync of a shot set goes through it)", () => {
    setEnv(SHOTS_DIR_ENV, inside);
    expect(() => shotRoot(cfg)).toThrow(/refusing/);
  });

  it("MIRROR_REFERENCE_DIR inside the checkout is refused by referenceRoot", () => {
    setEnv(REFERENCE_DIR_ENV, inside);
    expect(() => referenceRoot(cfg)).toThrow(/refusing/);
  });
});

describe("fixtures/pull-model.mjs (never run here: it talks to Studio Pro)", () => {
  it("takes the app and MCP port from src/config.ts (.claude/mendix-project.json) — none of its own", () => {
    const src = readFileSync(resolve(UI_ROOT, "fixtures", "pull-model.mjs"), "utf8");
    const code = src.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n"); // comments may name examples
    // The app's own port and name come from the project file at run time, never written into the script.
    expect(code).not.toContain(String(FILE.mcpPort));
    expect(code).not.toMatch(new RegExp(`['"]${FILE.instance.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}['"]`));
    for (const k of ["loadConfig", "clientFor", "proveApp"]) expect(code).toContain(k);
    expect(typeof FILE.mcpPort).toBe("number");
    const check = spawnSync(process.execPath, ["--check", resolve(UI_ROOT, "fixtures", "pull-model.mjs")], { encoding: "utf8" });
    expect(check.status, check.stderr).toBe(0);
  });
});
