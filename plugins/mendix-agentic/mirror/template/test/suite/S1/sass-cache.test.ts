// @vitest-environment node
/**
 * S1 — the content-addressed Sass cache (theme/sass-cache.ts).
 *
 * The thing this file exists to prevent is one failure: serving yesterday's stylesheet. So it
 * asserts what the key MUST notice (an edited input, a new one, a different checkout, another
 * Sass), what it must NOT reuse across (the configured checkout vs a temporary copy — `blast`
 * compiles both in one process), and that a hit's bytes are the compiler's own bytes.
 *
 * The store's own helpers are exercised against a THROWAWAY `uiRoot`, so a test never evicts the
 * real `ui/.cache/theme/sass/` entries the next command would have used.
 *
 * The suite's copy (SPB-164): the edited input is picked from this app's theme, not named.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { configFor, copyCheckout, readInCopy, removeCopy, writeInCopy } from "../../../src/app/checkout-copy.ts";
import { loadConfig } from "../../../src/config.ts";
import { cacheDirFor, compileTheme, sassPathsFrom } from "../../../theme/sass.ts";
import { CACHE_KEEP, cacheRoot, compileThemeCached, pruneCache, readCachedCss, sassCacheKey, SASS_CACHE_ENV, sassInputCandidates, writeCachedCss } from "../../../theme/sass-cache.ts";
import { notHere } from "../support/not-here.ts";

/**
 * The input the key tests edit: picked from this app's theme (SPB-164), the first SCSS source under
 * themesource/ that the key covers. Every Atlas theme has one; without one the two tests that edit it
 * are NOT RUN.
 */
const EDITED: string | undefined = sassInputCandidates(loadConfig({ env: {} }).realCheckout).find((rel) => rel.startsWith("themesource/") && rel.endsWith(".scss"));
/** A new partial beside EDITED, which nothing imports. */
const UNUSED = EDITED ? `${EDITED.slice(0, EDITED.lastIndexOf("/"))}/_mirror-key-unused.scss` : undefined;
const NO_INPUT = "this app's theme has no SCSS source under themesource/";

describe("S1 — the cache key: what it notices, and what it refuses to key at all", () => {
  let copy: string;
  let original: string;
  const saved = process.env[SASS_CACHE_ENV];

  beforeEach(() => {
    copy = copyCheckout("s1-sass-key");
    original = EDITED ? readInCopy(copy, EDITED) : "";
  });
  afterEach(() => {
    if (saved === undefined) delete process.env[SASS_CACHE_ENV];
    else process.env[SASS_CACHE_ENV] = saved;
    removeCopy(copy);
  });

  it("an edited input changes it; reverting the file brings the same key back", (ctx) => {
    if (!EDITED) return notHere(ctx, NO_INPUT);
    const cfg = configFor(copy);
    const paths = sassPathsFrom(cfg);
    const before = sassCacheKey(paths, "expanded", cfg);
    expect(before).toMatch(/^[0-9a-f]{40}$/);
    writeInCopy(copy, EDITED, `${original}\n.mirror-key-probe { color: red; }\n`);
    const edited = sassCacheKey(paths, "expanded", cfg);
    expect(edited).not.toBe(before);
    writeInCopy(copy, EDITED, original);
    expect(sassCacheKey(paths, "expanded", cfg)).toBe(before);
  });

  it("a NEW scss file under the roots changes it, even though nothing imports it", (ctx) => {
    if (!UNUSED) return notHere(ctx, NO_INPUT);
    // The key is a superset of the compile's real inputs on purpose: an extra file costs a miss,
    // a missing one would serve stale CSS.
    const cfg = configFor(copy);
    const before = sassCacheKey(sassPathsFrom(cfg), "expanded", cfg);
    writeInCopy(copy, UNUSED, ".x { color: red; }\n");
    expect(sassCacheKey(sassPathsFrom(cfg), "expanded", cfg)).not.toBe(before);
    expect(sassInputCandidates(copy)).toContain(UNUSED);
  });

  it("the output style and Mendix's Sass are part of it", () => {
    const cfg = configFor(copy);
    const paths = sassPathsFrom(cfg);
    expect(sassCacheKey(paths, "compressed", cfg)).not.toBe(sassCacheKey(paths, "expanded", cfg));
    expect(sassCacheKey({ ...paths, sassSnapshot: resolve(copy, "no-such-snapshot") }, "expanded", cfg)).toBeNull();
  });

  it("a compile of another folder is not keyed AT ALL — blast compiles a temp copy in this process", () => {
    // Identical content in two places must never share an entry: that is the one collision this
    // cache could make that a screenshot would not reveal.
    const real = loadConfig({ env: {} });
    const copyCfg = configFor(copy);
    expect(sassCacheKey(sassPathsFrom(real), "expanded", real)).not.toBe(sassCacheKey(sassPathsFrom(copyCfg), "expanded", copyCfg));
    // paths.checkout ≠ config.checkout (exactly blast's baseline compile): no key, so no store.
    expect(sassCacheKey({ ...sassPathsFrom(real), checkout: copy }, "expanded", real)).toBeNull();
    expect(sassCacheKey(sassPathsFrom(copyCfg), "expanded")).toBeNull();
  });

  it("MIRROR_SASS_CACHE=0 turns it off", () => {
    const cfg = configFor(copy);
    process.env[SASS_CACHE_ENV] = "0";
    expect(sassCacheKey(sassPathsFrom(cfg), "expanded", cfg)).toBeNull();
    process.env[SASS_CACHE_ENV] = "1";
    expect(sassCacheKey(sassPathsFrom(cfg), "expanded", cfg)).not.toBeNull();
  });
});

describe("S1 — the store: atomic, bounded, and never a half-written entry", () => {
  let fakeUi: string;
  beforeEach(() => {
    fakeUi = mkdtempSync(resolve(tmpdir(), "mirror-s1-sasscache-"));
  });
  afterEach(() => rmSync(fakeUi, { recursive: true, force: true }));

  it("writes, reads back the same bytes, and leaves no .tmp- folder behind", () => {
    const css = Buffer.from(".a { color: red; }\n");
    writeCachedCss(fakeUi, "k".repeat(40), css);
    expect(readCachedCss(fakeUi, "k".repeat(40))?.equals(css)).toBe(true);
    expect(readdirSync(cacheRoot(fakeUi)).filter((n) => n.startsWith(".tmp-"))).toEqual([]);
    expect(readCachedCss(fakeUi, "z".repeat(40))).toBeNull();
  });

  it("the first writer wins; a second write of the same key leaves the entry untouched", () => {
    writeCachedCss(fakeUi, "a".repeat(40), Buffer.from("first"));
    writeCachedCss(fakeUi, "a".repeat(40), Buffer.from("second"));
    expect(readCachedCss(fakeUi, "a".repeat(40))?.toString()).toBe("first");
  });

  it(`keeps the ${CACHE_KEEP} most recently used entries and drops the rest`, () => {
    const root = cacheRoot(fakeUi);
    mkdirSync(root, { recursive: true });
    const names = Array.from({ length: CACHE_KEEP + 4 }, (_, i) => String(i).padStart(40, "0"));
    names.forEach((name, i) => {
      mkdirSync(resolve(root, name));
      writeFileSync(resolve(root, name, "theme.compiled.css"), "x");
      const when = new Date(Date.now() - (names.length - i) * 60_000);
      utimesSync(resolve(root, name), when, when);
    });
    pruneCache(fakeUi);
    expect(readdirSync(root).sort()).toEqual(names.slice(4).sort());
  });

  it("a hit touches its entry, so what is in use is what survives a prune", () => {
    const root = cacheRoot(fakeUi);
    mkdirSync(root, { recursive: true });
    const oldest = "b".repeat(40);
    writeCachedCss(fakeUi, oldest, Buffer.from("old"));
    const when = new Date(Date.now() - 24 * 60 * 60 * 1000);
    utimesSync(resolve(root, oldest), when, when);
    expect(statSync(resolve(root, oldest)).mtimeMs).toBeLessThan(Date.now() - 60_000);
    readCachedCss(fakeUi, oldest);
    expect(statSync(resolve(root, oldest)).mtimeMs).toBeGreaterThan(Date.now() - 60_000);
  });
});

describe("S1 — a cache hit is the compiler's own bytes", () => {
  let copy: string | undefined;
  afterAll(() => removeCopy(copy));

  it("compiles once, then answers from the cache with bytes identical to an uncached compile", async () => {
    copy = copyCheckout("s1-sass-hit");
    const cfg = configFor(copy);
    const paths = sassPathsFrom(cfg);

    const plainDir = cacheDirFor(cfg.uiRoot, "s1-plain", cfg.checkout);
    const plain = await compileTheme(paths, plainDir, { config: cfg });
    expect(plain.ok, plain.stderr).toBe(true);

    const missDir = cacheDirFor(cfg.uiRoot, "s1-miss", cfg.checkout);
    const miss = await compileThemeCached(paths, missDir, { config: cfg });
    expect(miss.fromCache).toBeFalsy();

    const hitDir = cacheDirFor(cfg.uiRoot, "s1-hit", cfg.checkout);
    const hit = await compileThemeCached(paths, hitDir, { config: cfg });
    expect(hit.fromCache).toBe(true);
    expect(hit.ok).toBe(true);
    expect(hit.exitCode).toBe(0);
    expect(hit.css!.equals(plain.css!)).toBe(true);
    // the caller's own folder is left exactly as an uncached compile leaves it, minus the .map
    expect(readFileSync(hit.outFile).equals(plain.css!)).toBe(true);
    expect(readdirSync(hitDir)).toEqual(["theme.compiled.css"]);
    expect(readdirSync(plainDir).sort()).toEqual(["theme.compiled.css", "theme.compiled.css.map"]);

    // and a hit keeps the guard that stops any compile writing into a checkout
    await expect(compileThemeCached(paths, resolve(cfg.checkout, "theme-cache", "web"), { config: cfg })).rejects.toThrow(/checkout/);

    for (const d of [plainDir, missDir, hitDir]) rmSync(d, { recursive: true, force: true });
  }, 180_000);
});
