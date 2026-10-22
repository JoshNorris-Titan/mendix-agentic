/**
 * `npm run flows:generate` / `npm run flows:check` (M5 plan P4 step 2).
 *
 * GENERATE writes `src/flows/generated/**` from the build's `deployment/model/model.mdp` and prints
 * what it generated and what it REFUSED, with the reason for each refusal — a refused flow is not
 * registered and stays a sample binding or a loud stub (D7).
 *
 * CHECK (`--check`) regenerates in memory and compares byte for byte with what is on disk, the way
 * `roundtrip` compares `emit(seed(json))` with `json`: a hand edit to a generated file, or a model
 * change nobody regenerated for, exits 1 and names every file that differs. It is what keeps the
 * generated tree honest, and `verify` runs it.
 *
 * Exit: 0 all good · 1 a difference (check) or a write failed · 2 usage.
 *
 * Build-stale like everything read from `deployment/`: `model.mdp` is the last F5, not the last save.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { loadConfig, UI_ROOT } from "../src/config.ts";
import { generateFlows, GENERATED_DIR } from "../src/flows/codegen/index.ts";

const args = process.argv.slice(2);
const check = args.includes("--check");
const verbose = args.includes("--verbose");
const unknown = args.filter((a) => a !== "--check" && a !== "--verbose");
if (unknown.length > 0) {
  console.error(`usage: flows [--check] [--verbose]\n  unknown argument(s): ${unknown.join(", ")}`);
  process.exit(2);
}

/** Every file under `src/flows/generated/`, relative to ui/, in sorted order. */
function existingFiles() {
  const root = resolve(UI_ROOT, GENERATED_DIR);
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry.endsWith(".ts")) out.push(relative(UI_ROOT, full).split("\\").join("/"));
    }
  };
  try {
    walk(root);
  } catch {
    // the tree does not exist yet
  }
  return out.sort();
}

const cfg = loadConfig();
const result = generateFlows(cfg);
const wanted = new Map(result.files.map((f) => [f.path, f.code]));
const present = existingFiles();

console.log(`flows: ${result.considered.length} flow(s) in scope; ${result.files.length - 1} generated, ${result.refused.length} refused`);
for (const r of result.refused) console.log(`  refused  ${r.flow}\n           ${r.reason}`);
if (verbose) for (const f of result.files) console.log(`  ${check ? "check" : "write"}    ${f.path}`);

if (!check) {
  for (const [path, code] of wanted) {
    const full = resolve(UI_ROOT, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, code, "utf8");
  }
  for (const path of present) {
    if (wanted.has(path)) continue;
    rmSync(resolve(UI_ROOT, path));
    console.log(`  removed  ${path}`);
  }
  console.log(`flows: wrote ${wanted.size} file(s) to ${GENERATED_DIR}/`);
  process.exit(0);
}

const problems = [];
for (const [path, code] of wanted) {
  let onDisk;
  try {
    onDisk = readFileSync(resolve(UI_ROOT, path), "utf8");
  } catch {
    problems.push(`${path}: missing — run \`npm run flows:generate\``);
    continue;
  }
  if (onDisk !== code) {
    const a = onDisk.split("\n");
    const b = code.split("\n");
    const at = a.findIndex((line, i) => line !== b[i]);
    problems.push(`${path}: differs from the model at line ${at + 1}\n    on disk:   ${JSON.stringify(a[at] ?? "(end of file)")}\n    generated: ${JSON.stringify(b[at] ?? "(end of file)")}`);
  }
}
for (const path of present) if (!wanted.has(path)) problems.push(`${path}: not generated from any flow in scope — run \`npm run flows:generate\``);

if (problems.length > 0) {
  console.error(`flows: FAIL — ${problems.length} file(s) drifted from the model:`);
  for (const p of problems) console.error(`  ${p}`);
  console.error("  a generated flow is not edited by hand: write an override in src/flows/overrides/, which the registry resolves first.");
  process.exit(1);
}
console.log(`flows: SAME — ${wanted.size} generated file(s) match the model`);
