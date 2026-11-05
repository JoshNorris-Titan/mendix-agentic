/**
 * The S8 translator tests' Data grid 2: a synthetic page around one grid
 * (./fixtures/datagrid.historic.json), the same in every app.
 *
 * WHAT IT IS. Data grid 2 model JSON as Studio Pro stores it (first copied from a real page's pull,
 * then made synthetic: every module, entity, association, page, layout and class name is `Sample.*` /
 * `sx-*`, so no app needs to have them; the icons are the engine-known Atlas_Core.Atlas set). Six columns (three attribute, three custom content, with
 * role-gated buttons and check boxes inside), seven header filters (textFilter1–3, drop_downFilter1–4:
 * "auto" and "linked", over String, Boolean and Enumeration attributes), a header button, an XPath
 * source — the shapes the translator tests exercise. The page wrapper is a title, layout, parameters
 * and variables around the grid alone (prepareEdit refuses a widget subtree).
 *
 * NO COMPILED ORACLE. Nothing in any build was compiled from this JSON, so a test over it proves what
 * the TRANSLATOR does with these shapes (seed → TSX → emit), never that the mirror matches the real
 * widget.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "../../../src/config.ts";
import { seed } from "../../../translator/index.ts";
import type { JsxElement } from "../../../translator/ir.ts";
import { findIn } from "./support.tsx";

/** The (synthetic) page the fixture's widget sits on. */
export const HISTORIC_PAGE = "Sample.Project_Overview";

const FILE = resolve(loadConfig().uiRoot, "test", "suite", "S8", "fixtures", "datagrid.historic.json");
const RAW = JSON.parse(readFileSync(FILE, "utf8")) as { page: Record<string, unknown> };

/** The page (a fresh copy each call): the grid, alone, in its page shell. */
export function historicPage(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(RAW.page)) as Record<string, unknown>;
}

/** One widget of the grid's subtree (a fresh copy), by name — `dataGrid2_1` itself, a filter, a button… */
export function historicWidget(name: string): Record<string, unknown> {
  const json = findIn(historicPage(), (o) => o.name === name && typeof o.$Type === "string" && o.appearance !== undefined);
  if (!json) throw new Error(`the ${HISTORIC_PAGE}.dataGrid2_1 fixture has no widget ${name}`);
  return json;
}

/** One widget of the fixture, seeded on its own (optionally mutated first). */
export function seededHistoric(name: string, mutate?: (json: Record<string, unknown>) => void): JsxElement {
  const json = historicWidget(name);
  mutate?.(json);
  const s = seed(json);
  if (!mutate && s.report.unmodelled && Object.keys(s.report.unmodelled).length) throw new Error(`fixture ${name} seeds with Unmodelled widgets: ${JSON.stringify(s.report.unmodelled)}`);
  return s.root;
}
