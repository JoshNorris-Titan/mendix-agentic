/**
 * Builds the role-gate table (src/data/gates.ts) from the checkout's compiled pages and layouts.
 * NODE ONLY (reads the file system). Regenerate after a Studio Pro build (F5) changed gates:
 *
 *   node --import tsx src/data/gates-build.ts            → writes fixtures/data/gates.json
 *   node --import tsx src/data/gates-build.ts --check    → exit 1 when the file is out of date
 *
 * The checkout is `mirror.config.json`'s (or MIRROR_CHECKOUT). Only a `_hasSomeRole(…)` (or the
 * guest check `_isNamedUser()`) that is the WHOLE wrapper expression, or the condition of
 * `conditional(_hasSomeRole(…), X, false)`, is a gate. The action table (`actions`) is every
 * ActionProperty / ListActionProperty (top-level, or one level into an object list) whose
 * `action.config.allowedRoles` is set.
 */
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, UI_ROOT } from "../config.ts";
import { compiledFileNames } from "../expr/compiled-files.ts";
import { isCall, readCompiledPage } from "../expr/compiled.ts";
import type { CompiledExpression } from "../expr/ast.ts";
import { splitRoleGate } from "../expr/oracle.ts";
import type { ActionEntry, ActionGate, Gate, GateTable } from "./gates.ts";

export const GATES_FILE = resolve(UI_ROOT, "fixtures", "data", "gates.json");

/** gates.ts's withoutInstance (not imported: gates.ts imports the JSON this script writes). */
const withoutInstance = (widgetId: string) => widgetId.replace(/(\.[^.]+\.[^.]+\.[^.]+)\.\d+$/, "$1");

const DIRS = ["pages", "layouts"] as const;

/** Every compiled page and layout — behind the W10 guard (src/expr/compiled-files.ts), so a build
 * whose pre-bundle output is gone is an error, not a table (or a staleness verdict) of no files. */
function compiledFiles(checkout: string): Array<{ rel: string; abs: string }> {
  const web = join(checkout, "deployment", "web");
  const out: Array<{ rel: string; abs: string }> = [];
  for (const d of DIRS) {
    for (const f of compiledFileNames(web, d)) out.push({ rel: `${d}/${f}`, abs: join(web, d, f) });
  }
  return out;
}

/** The compiled action's security, when its config names roles. */
function actionGateOf(v: unknown): ActionGate | undefined {
  if (!isCall(v, "ActionProperty") && !isCall(v, "ListActionProperty")) return undefined;
  const config = ((v.arg as { action?: { config?: { allowedRoles?: unknown; namedUser?: unknown } } } | undefined)?.action?.config) ?? {};
  if (!Array.isArray(config.allowedRoles)) return undefined;
  return { allowedRoles: config.allowedRoles.map(String), ...(config.namedUser === true ? { namedUser: true } : {}) };
}

/**
 * The actions with roles inside an object-list property (a pop-up menu's `basicItems`, a column's),
 * keyed `<property>.<index>.<key>` — e.g. `basicItems.1.action`.
 */
function nestedActions(key: string, v: unknown): Record<string, ActionGate> {
  const out: Record<string, ActionGate> = {};
  if (!Array.isArray(v)) return out;
  v.forEach((x, i) => {
    if (x === null || typeof x !== "object" || "$element" in x) return;
    for (const [k, y] of Object.entries(x as Record<string, unknown>)) {
      const a = actionGateOf(y);
      if (a) out[`${key}.${i}.${k}`] = a;
    }
  });
  return out;
}

/** Reads every gate — and every action that names roles — from the compiled files of `checkout`. */
export function buildGateTable(checkout: string = loadConfig().checkout): GateTable {
  const gates: Record<string, Gate> = {};
  const actions: Record<string, ActionEntry> = {};
  const mtimes: Record<string, string> = {};
  for (const { rel, abs } of compiledFiles(checkout)) {
    mtimes[rel] = statSync(abs).mtime.toISOString();
    const page = readCompiledPage(readFileSync(abs, "utf8"));
    for (const el of page.elements) {
      // Actions: a widget's own properties (a nested element is an element of its own), and one level
      // into an object-list property (`basicItems.1.action`).
      const own: Record<string, ActionGate> = {};
      for (const [key, v] of Object.entries(el.props)) {
        const a = actionGateOf(v);
        if (a) own[key] = a;
        else Object.assign(own, nestedActions(key, v));
      }
      if (Object.keys(own).length > 0) {
        const id = withoutInstance(el.widgetId.replace(/\$.*$/, ""));
        const prev = actions[id];
        if (prev) {
          if (JSON.stringify(prev.properties) !== JSON.stringify(own)) {
            throw new Error(`action conflict for ${id}: ${prev.file} ${JSON.stringify(prev.properties)} vs ${rel} ${JSON.stringify(own)}`);
          }
          prev.instances = (prev.instances ?? 1) + 1;
        } else actions[id] = { file: rel, properties: own };
      }

      if (el.component !== "$ConditionalVisibilityWrapper") continue;
      const m = /^(.*)\$visibility(?:\.\d+)?$/.exec(el.widgetId);
      if (!m) continue;
      const v = el.props.visible;
      if (!isCall(v, "ExpressionProperty")) continue;
      const { roles, rest, namedUser } = splitRoleGate((v.arg as { expression: CompiledExpression }).expression.expr);
      if (!roles) continue;
      const id = m[1]!;
      const gate: Gate = { roles, file: rel, combined: rest !== undefined, ...(namedUser ? { namedUser: true } : {}) };
      const prev = gates[id];
      if (prev) {
        if (prev.roles.join("|") !== roles.join("|")) {
          throw new Error(`gate conflict for ${id}: ${prev.file} [${prev.roles.join(", ")}] vs ${rel} [${roles.join(", ")}]`);
        }
        prev.instances = (prev.instances ?? 1) + 1;
        continue;
      }
      gates[id] = gate;
    }
  }
  const times = Object.values(mtimes).sort();
  return {
    $comment:
      "Role gates (gates) and the roles allowed to run each compiled action (actions), read from the compiled pages/layouts (deployment/web/**) by src/data/gates-build.ts. BUILD-STALE: " +
      "this reflects the last Studio Pro build (F5), not the live model. Regenerate: node --import tsx src/data/gates-build.ts",
    staleness: "build-stale",
    builtFrom: { checkout, builtAt: new Date().toISOString(), mtimes, newestMtime: times.at(-1) ?? "", oldestMtime: times[0] ?? "" },
    gates: Object.fromEntries(Object.entries(gates).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
    actions: Object.fromEntries(Object.entries(actions).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
  };
}

export interface GateStaleness {
  /** True when any compiled file changed (mtime), appeared or disappeared since the table was built. */
  stale: boolean;
  changed: string[];
  added: string[];
  removed: string[];
}

/** Compares a table's recorded mtimes with the checkout's compiled files now. */
export function gateTableStaleness(table: GateTable, checkout: string = loadConfig().checkout): GateStaleness {
  const now = new Map(compiledFiles(checkout).map((f) => [f.rel, statSync(f.abs).mtime.toISOString()]));
  const changed: string[] = [];
  const removed: string[] = [];
  for (const [rel, t] of Object.entries(table.builtFrom.mtimes)) {
    const cur = now.get(rel);
    if (cur === undefined) removed.push(rel);
    else if (cur !== t) changed.push(rel);
  }
  const added = [...now.keys()].filter((rel) => !(rel in table.builtFrom.mtimes));
  return { stale: changed.length + added.length + removed.length > 0, changed, added, removed };
}

/** The file's content for a table (stable formatting, so a rebuild with no changes is a no-op diff apart from times). */
export function serializeGateTable(table: GateTable): string {
  return `${JSON.stringify(table, null, 2)}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const table = buildGateTable();
  if (process.argv.includes("--check")) {
    const current = JSON.parse(readFileSync(GATES_FILE, "utf8")) as GateTable;
    const same = JSON.stringify(current.gates) === JSON.stringify(table.gates) && JSON.stringify(current.actions) === JSON.stringify(table.actions);
    const st = gateTableStaleness(current);
    console.log(`gates: ${same ? "up to date" : "OUT OF DATE"}; compiled files ${st.stale ? `changed since the table was built (${st.changed.length + st.added.length + st.removed.length})` : "unchanged"}`);
    process.exit(same ? 0 : 1);
  }
  writeFileSync(GATES_FILE, serializeGateTable(table));
  console.log(
    `wrote ${Object.keys(table.gates).length} gates and ${Object.keys(table.actions ?? {}).length} widgets' action roles from ${Object.keys(table.builtFrom.mtimes).length} compiled files → ${GATES_FILE}`,
  );
}
