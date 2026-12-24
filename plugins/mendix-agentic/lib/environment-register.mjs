// The one reader of a project's docs/environment-register.md (SPB-291): the values each Mendix Cloud environment should have.
// cloud-environment (lib/portal-environment.mjs) and the release runbook (release-runbook's cloud-read.mjs) both read it here. The
// starter's template, new-mendix-project/templates/environment-register.md, says how it is written.
//
//   * Headings, column names and environment names are matched without regard to case; the name of a constant or an event is exact.
//   * A constant is a secret in an environment when any of its rows says so: `yes` under Secret, or `set` under that environment.
//   * What a cell means, and whether two are the same, is cellMeans and sameCell in lib/portal-hide.mjs.
import fs from "node:fs";
import path from "node:path";
import { is } from "./portal-deploy.mjs";
export const REGISTER = "docs/environment-register.md";
export const isYes = (v) => /^(yes|y|true|x)$/i.test(String(v ?? "").trim());

// { header, envs, rows, has(column), row(name) }; a row is { line, name, of(column) }: "" for an empty cell, undefined for a column that isn't there
function table(lines, heading, nameColumn, fixed) {
  const found = [];
  let i = lines.findIndex((l) => is(l.trim(), `## ${heading}`));
  if (i >= 0) for (i++; i < lines.length && !lines[i].startsWith("## "); i++) {
    const l = lines[i].trim();
    if (l.startsWith("|")) found.push({ line: i + 1, cells: l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/^`|`$/g, "")) });
    else if (found.length) break;
  }
  const header = found[0]?.cells ?? [], at = (column) => header.findIndex((h) => is(h, column)), first = Math.max(0, at(nameColumn));
  const rows = found.slice(2).filter(({ cells }) => cells.some((c) => c && !/^\{\{.*\}\}$/.test(c)))   // not the template's own placeholder
    .map(({ line, cells }) => ({ line, name: cells[first] ?? "", of: (column) => (at(column) < 0 ? undefined : cells[at(column)] ?? "") }));
  return { header, envs: header.filter((h) => ![nameColumn, ...fixed, "Notes"].some((f) => is(f, h))), rows, has: (column) => at(column) >= 0, row: (name) => rows.find((r) => r.name === name) ?? null };
}
/** The register of a workspace, or null when it has none. One that is there but can't be read is an error, never "none". */
export function readRegister(workspace) {
  let text;
  try { text = fs.readFileSync(path.join(workspace, REGISTER), "utf8"); } catch (e) {
    if (["ENOENT", "ENOTDIR"].includes(e.code)) return null;
    throw new Error(`the environment register (${REGISTER}) is there but couldn't be read (${e.code ?? e.message})`);
  }
  const lines = text.split(/\r?\n/);
  const constants = table(lines, "Constants", "Constant", ["Type", "Secret", "Model default"]);
  const secretRow = (r, env) => isYes(r.of("Secret")) || is(r.of(env), "set");
  return { constants, events: table(lines, "Scheduled events", "Scheduled event", ["Flow", "Runs"]), headers: table(lines, "HTTP headers", "Header", ["Value"]),
    secret: (name, env) => constants.rows.some((r) => r.name === name && secretRow(r, env)),
    secrets: (env) => new Set(constants.rows.filter((r) => secretRow(r, env)).map((r) => r.name)) };
}
