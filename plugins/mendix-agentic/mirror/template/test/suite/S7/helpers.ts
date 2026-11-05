/**
 * Shared set-up for the suite's S7 tests: the config, the pages the suite ships (../S6/shipped.ts) and
 * their TSX as `materialize` would write it (the seed of the fixture), a patch builder that writes
 * nothing, an element-block finder for editing seeded TSX, temp folders removed after each test file,
 * and the pickers that choose a page of THIS app (a mirrored page with a fixture, a compiled page) by
 * what it holds, never by name.
 */
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll } from "vitest";
import { removeCopy } from "../../../src/app/checkout-copy.ts";
import { loadConfig } from "../../../src/config.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import type { JsonValue } from "../../../translator/ir.ts";
import { buildPatch, type PatchResult } from "../../../translator/patch/patch.ts";
import { loadDesignDefinitions } from "../../../translator/design-defs.ts";
import { seed } from "../../../translator/seed.ts";
import type { ShippedPage } from "../S6/shipped.ts";

export { ACCOUNT_EDIT, ACCOUNT_NEW, ACCOUNT_OVERVIEW, ACCOUNT_OVERVIEW as OVERVIEW, POPUP_SUCCESS, SHIPPED } from "../S6/shipped.ts";

export const cfg = loadConfig();
export const defs = loadDesignDefinitions(cfg.checkout);

export const read = (rel: string) => readFileSync(resolve(cfg.uiRoot, rel), "utf8");
export const json = (rel: string) => JSON.parse(read(rel)) as JsonValue;

/** A page's TSX as `materialize` would write it: seeded from its fixture. */
export function tsxOf(p: ShippedPage): string {
  return seed(json(p.fixture), { page: p.page, designDefinitions: defs }).tsx;
}

/** Replaces exactly one occurrence of `find` after the first occurrence of `anchor` (throws when absent). */
export function editAfter(src: string, anchor: string, find: string, replace: string): string {
  const a = src.indexOf(anchor);
  if (a < 0) throw new Error(`anchor not found: ${anchor}`);
  const i = src.indexOf(find, a);
  if (i < 0) throw new Error(`"${find}" not found after ${anchor}`);
  return src.slice(0, i) + replace + src.slice(i + find.length);
}

/**
 * The whole element of the LEAF widget named `name` (`<Tag name="…" … />` or `<Tag …>text</Tag>`) in
 * seeded TSX. Leaf only: the closing tag is the first one after the name.
 */
export function leafBlock(tsx: string, name: string): string {
  const at = tsx.indexOf(`name="${name}"`);
  if (at < 0) throw new Error(`no element named ${name}`);
  const start = tsx.lastIndexOf("<", at);
  const open = /^<([A-Za-z]+)/.exec(tsx.slice(start));
  if (!open) throw new Error(`cannot find the opening tag of ${name}`);
  const tag = open[1]!;
  const close = tsx.indexOf(`</${tag}>`, at);
  const selfClose = tsx.indexOf("/>", at);
  const end = close >= 0 && (selfClose < 0 || close < selfClose) ? close + `</${tag}>`.length : selfClose + 2;
  return tsx.slice(start, end);
}

const made: string[] = [];

/** A fresh `<tmpdir>/mirror-s7-<label>-XXXXXX`, deleted after the test file that asked for it. */
export function tempDir(label: string): string {
  const dir = mkdtempSync(resolve(tmpdir(), `mirror-s7-${label}-`));
  made.push(dir);
  return dir;
}

/** Deletes every tempDir() made so far (registered below for each test file importing this module). */
export function removeTempDirs(): void {
  for (const dir of made.splice(0)) removeCopy(dir);
}

// Each test file gets its own instance of this module, so this runs once per file, after its tests.
afterAll(removeTempDirs);

/** buildPatch for a page, an edited TSX and a baseline fixture — writes nothing. */
export function patchOf(page: string, fixture: string, tsx: string, renames?: Array<{ from: string; to: string }>): PatchResult {
  return buildPatch({
    page,
    baseline: json(fixture),
    baselineFile: resolve(cfg.uiRoot, fixture),
    tsx,
    tsxFile: resolve(cfg.uiRoot, "test/suite/S7/(edited).tsx"),
    ...(renames ? { renames } : {}),
    uiRoot: cfg.uiRoot,
    checkout: cfg.checkout,
    ledgerDir: resolve(tmpdir(), "mirror-s7-ledger-unwritten"),
    designDefinitions: defs,
  });
}

/** This app's mirrored pages (src/pages/registry.ts) that have a fixture in fixtures/model/. */
export function mirroredWithFixture(): string[] {
  return MIRRORED_PAGES.map((p) => p.name).filter((p) => existsSync(resolve(cfg.uiRoot, "fixtures", "model", `${p}.json`)));
}

export const NO_MIRRORED_PAGE = "the app mirrors no page with a fixture yet (src/pages/registry.ts, fixtures/model/)";
