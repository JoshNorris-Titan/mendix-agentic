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
 *   npm run oracle                     the mirrored pages (src/pages/registry.ts)
 *   npm run oracle -- --all            every page of the app's modules
 *   npm run oracle -- --write-order    also rewrite src/model/property-order.json from the pull
 *   npm run oracle -- --save <dir>     save the MCP pull (JSON per page) for offline comparison
 *                                      (never inside the Mendix app's folder: assertNotRealCheckout)
 *   npm run oracle -- --from <dir>     compare against a saved pull instead of calling Studio Pro
 *
 * Exit: 0 identical (or skipped) · 1 a page differs, or `--write-order` kept a type's recorded
 * order because the pull's orders for it disagree · 2 usage / the pull failed.
 *
 * READ-ONLY on both sides: the MCP client refuses every tool that is not a read, and the disk
 * reader only reads. The app is proved before the first read (src/mcp.ts → proveApp).
 *
 * Starter: Studio Pro 11.15's Image-property shape is folded back first (src/mcp.ts →
 * normalizeMcpPage), so the comparison is of everything else; the POC compared identical after it.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const UI = resolve(fileURLToPath(import.meta.url), "..", "..");
const { loadConfig, assertNotRealCheckout } = await import(pathToFileURL(join(UI, "src", "config.ts")).href);
const { listPages, readPage, listAppModules } = await import(pathToFileURL(join(UI, "src", "model", "read.ts")).href);
const { clientFor, proveApp, normalizeMcpPage } = await import(pathToFileURL(join(UI, "src", "mcp.ts")).href);
const { MIRRORED_PAGES } = await import(pathToFileURL(join(UI, "src", "pages", "registry.ts")).href);

const cfg = loadConfig();
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

const client = clientFor(cfg);
const url = client.url;
const call = (name, args) => client.json(name, args);

/** Proves the app (module sets equal) before the first read. */
async function guardInstance() {
  await proveApp(client, cfg);
}

/** The pages to compare. */
function pageNames() {
  if (flag("--all")) return (cfg.modules.length ? [...cfg.modules] : listAppModules(cfg.checkout)).flatMap((m) => listPages(cfg.checkout, m));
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
        if (!(err instanceof Error) || !/does not serve/.test(err.message)) {
          console.error(`oracle: VERDICT unreachable — no Studio Pro answering on ${url}`);
        }
        return 2;
      }
      console.log(`oracle: SKIPPED — no Studio Pro answering on ${url} (${err.message.split("\n")[0]}).`);
      console.log("oracle: the disk reader is the pull's source and needs none; run this with Studio Pro open, or MIRROR_ORACLE=required, to prove conformance.");
      return 0;
    }
    for (const qn of names) {
      const [moduleName, ...rest] = qn.split(".");
      const page = normalizeMcpPage(await call("pg_read_page", { moduleName, pageName: rest.join("."), depth: 1000 }));
      const dots = JSON.stringify(page).split('"..."').length - 1;
      if (dots) {
        console.error(`oracle: ${qn}: ${dots} "..." nodes left at depth 1000`);
        return 2;
      }
      pulled.set(qn, page);
    }
  }

  if (save) {
    assertNotRealCheckout(resolve(save), cfg);
    mkdirSync(save, { recursive: true });
    for (const [qn, page] of pulled) writeFileSync(join(save, `${qn}.json`), `${JSON.stringify(page, null, 2)}\n`);
    console.log(`oracle: saved ${pulled.size} page(s) to ${save}`);
  }

  if (flag("--write-order")) {
    const byType = new Map();
    for (const page of pulled.values()) collectOrders(page, byType);
    // Starter: MERGE into the table instead of replacing it. A young app's pages use few widget
    // types, and replacing would drop the order of every type it does not use yet (the shipped
    // table came from 60+ pages). A type the pull saw takes the pulled order; the rest are kept.
    // A type whose orders disagree between pages (a pluggable widget's object keys can: its
    // definition order varies, seen on 11.12) keeps its recorded order, named on stderr and
    // counted, and the run exits 1 so a real reader change after an upgrade is not swallowed.
    const file = join(UI, "src", "model", "property-order.json");
    const before = JSON.parse(readFileSync(file, "utf8"));
    const table = { ...before };
    const kept = [];
    for (const t of byType.keys()) {
      try {
        table[t] = mergeOrder(byType.get(t));
      } catch (e) {
        kept.push(t);
        console.error(`oracle: ${t}: ${e.message} — kept its recorded order`);
      }
    }
    const sorted = Object.fromEntries(Object.keys(table).sort().map((t) => [t, table[t]]));
    writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
    const changed = [...byType.keys()].filter((t) => JSON.stringify(before[t]) !== JSON.stringify(table[t]));
    console.log(`oracle: merged ${byType.size} type(s) from ${pulled.size} page(s) into src/model/property-order.json; ${changed.length} changed${changed.length ? `: ${changed.sort().join(", ")}` : ""}${kept.length ? `; ${kept.length} kept their recorded order (orders disagree): ${kept.sort().join(", ")}` : ""}`);
    console.log("oracle: re-run without --write-order to compare (the table is loaded at import time).");
    return kept.length ? 1 : 0;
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
