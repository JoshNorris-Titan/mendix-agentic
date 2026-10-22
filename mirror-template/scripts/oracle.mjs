/**
 * `npm run oracle` — the MCP conformance oracle for the disk model reader (M5 D3, P3 step 2; R4).
 *
 * The disk reader (`src/model/`) is the fixture pull's source, so a fixture pull needs no running
 * Studio Pro. But `mprcontents` is an undocumented internal format, and a Studio Pro upgrade can
 * change it. This step is the mitigation: it reads each page BOTH ways — the disk reader, and
 * `pg_read_page` over the running Studio Pro's MCP server — and requires them to be **identical**,
 * key order included.
 *
 * It is opt-in by design: with no Studio Pro answering it prints SKIPPED and exits 0, so `verify`
 * and every pull work with Studio Pro closed. Set MIRROR_ORACLE=required (or pass --required) to
 * turn "no Studio Pro" into a failure — that is what you run before trusting a pull after a
 * Studio Pro upgrade.
 *
 *   npm run oracle                     the six mirrored pages
 *   npm run oracle -- --all            every Main page (59)
 *   npm run oracle -- --write-order    also rewrite src/model/property-order.json from the pull
 *   npm run oracle -- --save <dir>     save the MCP pull (JSON per page) for offline comparison
 *   npm run oracle -- --from <dir>     compare against a saved pull instead of calling Studio Pro
 *
 * Exit: 0 identical (or skipped) · 1 a page differs · 2 usage / the pull failed.
 *
 * READ-ONLY on both sides: the MCP client refuses every tool that is not a read, and the disk
 * reader only reads. The instance is proved before the first read, parsed explicitly (Appendix A,
 * and G6 — never a regex built in a template literal).
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const UI = resolve(fileURLToPath(import.meta.url), "..", "..");
const { loadConfig } = await import(pathToFileURL(join(UI, "src", "config.ts")).href);
const { listPages, readPage } = await import(pathToFileURL(join(UI, "src", "model", "read.ts")).href);
const { MIRRORED_PAGES } = await import(pathToFileURL(join(UI, "src", "pages", "registry.ts")).href);

const cfg = loadConfig();
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

const READ_ONLY = new Set(["pg_read_page", "ped_read_document", "ped_get_schema", "read_file", "list_modules"]);
const instance = process.env.MIRROR_INSTANCE || cfg.instance;
const port = process.env.MIRROR_MCP_PORT || cfg.file.mcpPort;
const url = process.env.MCP_URL || `http://localhost:${port}/mcp`;
let rpcId = 1;

async function call(name, args) {
  if (!READ_ONLY.has(name)) throw new Error(`refusing non-read tool ${name}`);
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method: "tools/call", params: { name, arguments: args } }),
  });
  const j = await r.json();
  if (j.error) throw new Error(`${name}: ${JSON.stringify(j.error)}`);
  if (j.result?.isError) throw new Error(`${name}: ${j.result.content?.[0]?.text}`);
  const text = j.result.content[0].text;
  return name === "read_file" ? text : JSON.parse(text);
}

/** Appendix A's guard, with an explicit parse. */
async function guardInstance() {
  const marker = await call("read_file", { path: "/theme/web/_instance-id.scss" });
  const line = marker.split("\n").map((l) => l.trim()).find((l) => /^\/\/\s*instance:/i.test(l)) || "";
  const served = line.replace(/^\/\/\s*instance:\s*/i, "").trim();
  if (served !== instance) throw new Error(`the MCP server at ${url} serves instance "${served}", not "${instance}"`);
}

/** The pages to compare. */
function pageNames() {
  if (flag("--all")) return listPages(cfg.checkout, "Main");
  return MIRRORED_PAGES.map((p) => p.name);
}

/** Every key sequence per $Type in a pulled page, for the order table. */
function collectOrders(value, into) {
  if (Array.isArray(value)) return void value.forEach((v) => collectOrders(v, into));
  if (value && typeof value === "object") {
    if (typeof value.$Type === "string") {
      const list = into.get(value.$Type) ?? [];
      list.push(Object.keys(value));
      into.set(value.$Type, list);
    }
    Object.values(value).forEach((v) => collectOrders(v, into));
  }
}

/**
 * Merges the observed key sequences of one $Type into one total order.
 *
 * Every sequence is a subsequence of the type's full property list (a property is omitted when it
 * is empty — src/model/light.ts), so "a before b" from any sequence is a real constraint; a
 * topological sort over all of them is the full order. Keys whose relative order nothing observed
 * (two mutually exclusive properties, e.g. a page variable's `pageParameter` and `widget`) keep
 * first-seen order, which cannot matter: they never appear together.
 */
function mergeOrder(sequences) {
  const after = new Map();
  const seen = [];
  for (const seq of sequences) {
    for (const k of seq) {
      if (after.has(k)) continue;
      after.set(k, new Set());
      seen.push(k);
    }
    for (let i = 0; i < seq.length; i++) for (let j = i + 1; j < seq.length; j++) after.get(seq[j]).add(seq[i]);
  }
  const out = [];
  const done = new Set();
  let progress = true;
  while (out.length < seen.length && progress) {
    progress = false;
    for (const k of seen) {
      if (done.has(k)) continue;
      const deps = after.get(k);
      if ([...deps].every((d) => done.has(d))) {
        out.push(k);
        done.add(k);
        progress = true;
      }
    }
  }
  if (out.length < seen.length) throw new Error(`property order for a type is cyclic: ${seen.filter((k) => !done.has(k)).join(", ")}`);
  return out;
}

/** A readable first difference between two JSON values, key order included. */
function firstDifference(a, b, path = "") {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return `${path}: ${Array.isArray(a) ? "array" : typeof a} on disk, ${Array.isArray(b) ? "array" : typeof b} from Studio Pro`;
    if (a.length !== b.length) return `${path}: ${a.length} items on disk, ${b.length} from Studio Pro`;
    for (let i = 0; i < a.length; i++) {
      const d = firstDifference(a[i], b[i], `${path}/${i}`);
      if (d) return d;
    }
    return undefined;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.join("|") !== kb.join("|")) {
      const only = (x, y) => x.filter((k) => !y.includes(k));
      const extra = only(ka, kb);
      const missing = only(kb, ka);
      if (extra.length || missing.length) return `${path} (${a.$Type ?? b.$Type ?? "?"}): ${extra.length ? `disk has extra ${extra.join(", ")}` : ""}${extra.length && missing.length ? "; " : ""}${missing.length ? `disk is missing ${missing.join(", ")}` : ""}`;
      return `${path} (${a.$Type ?? "?"}): key order ${ka.join("|")} on disk, ${kb.join("|")} from Studio Pro`;
    }
    for (const k of ka) {
      const d = firstDifference(a[k], b[k], `${path}/${k}`);
      if (d) return d;
    }
    return undefined;
  }
  if (a !== b) return `${path}: ${JSON.stringify(a)} on disk, ${JSON.stringify(b)} from Studio Pro`;
  return undefined;
}

async function main() {
  const names = pageNames();
  const from = opt("--from");
  const save = opt("--save");
  const required = flag("--required") || process.env.MIRROR_ORACLE === "required";

  /** @type {Map<string, unknown>} */
  const pulled = new Map();
  if (from) {
    for (const f of readdirSync(from)) if (f.endsWith(".json")) pulled.set(f.slice(0, -5), JSON.parse(readFileSync(join(from, f), "utf8")));
    console.log(`oracle: reading ${pulled.size} saved page(s) from ${from}`);
  } else {
    try {
      await guardInstance();
    } catch (err) {
      if (required) {
        console.error(`oracle: ${err.message}`);
        // The machine verdict line the gate reads. NOT REACHING Studio Pro is a precondition
        // nobody at a keyboard can fix from here, so `npm run nightly` reports it PENDING (exit 0,
        // and it names what would clear it) rather than red — a path that is red every night the
        // model checkout happens to be closed is a path nobody reads. Reaching a Studio Pro that
        // serves the WRONG instance is a real fault and gets no such line: it is still FAIL.
        if (!(err instanceof Error) || !/serves instance/.test(err.message)) {
          console.error(`oracle: VERDICT unreachable — no Studio Pro answering on ${url}`);
        }
        return 2;
      }
      console.log(`oracle: SKIPPED — no Studio Pro answering on ${url} (${err.message.split("\n")[0]}).`);
      console.log("oracle: the disk reader is the pull's source and needs none; run this with Studio Pro open, or MIRROR_ORACLE=required, to prove conformance.");
      return 0;
    }
    for (const qn of names) {
      const [moduleName, pageName] = qn.split(".");
      const page = await call("pg_read_page", { moduleName, pageName, depth: 1000 });
      const dots = JSON.stringify(page).split('"..."').length - 1;
      if (dots) {
        console.error(`oracle: ${qn}: ${dots} "..." nodes left at depth 1000`);
        return 2;
      }
      pulled.set(qn, page);
    }
  }

  if (save) {
    mkdirSync(save, { recursive: true });
    for (const [qn, page] of pulled) writeFileSync(join(save, `${qn}.json`), `${JSON.stringify(page, null, 2)}\n`);
    console.log(`oracle: saved ${pulled.size} page(s) to ${save}`);
  }

  if (flag("--write-order")) {
    const byType = new Map();
    for (const page of pulled.values()) collectOrders(page, byType);
    const table = {};
    for (const t of [...byType.keys()].sort()) table[t] = mergeOrder(byType.get(t));
    const file = join(UI, "src", "model", "property-order.json");
    writeFileSync(file, `${JSON.stringify(table, null, 2)}\n`);
    console.log(`oracle: wrote ${Object.keys(table).length} types to src/model/property-order.json (from ${pulled.size} page(s))`);
    console.log("oracle: re-run without --write-order to compare (the table is loaded at import time).");
    return 0;
  }

  let differing = 0;
  for (const [qn, page] of pulled) {
    const disk = readPage(cfg.checkout, qn);
    const diff = firstDifference(disk, page);
    if (diff) {
      differing++;
      console.log(`oracle: ${qn.padEnd(40)} DIFFERS  ${diff}`);
    } else {
      console.log(`oracle: ${qn.padEnd(40)} SAME`);
    }
  }
  console.log(`oracle: ${pulled.size - differing}/${pulled.size} page(s) identical to pg_read_page (checkout ${cfg.checkout})`);
  return differing ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(`oracle: ${err.message}`);
    process.exit(2);
  },
);
