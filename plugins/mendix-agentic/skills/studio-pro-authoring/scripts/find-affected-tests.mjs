#!/usr/bin/env node
// Which unit tests touch the things a change touched? Reads every test microflow over the
// Studio Pro connection (read-only) and searches each one's full definition for the names given.
// This replaces mxcli's callers/refs sweep; the live model is the source.
//
//   node find-affected-tests.mjs [--port 7790] [--module <M>] [--folder "<path>"]   (default: tests.unitFolder)
//                                [--literal <text>]... <QualifiedName> [<QualifiedName> ...]
//
// Names are qualified: flows (Main.SUB_Order_Recalculate), entities (Main.Order), attributes
// (Main.Order.Status), associations, enumerations (Main.OrderStatus), constants.
// --all reads every microflow in the folder, not only UT_/TEST_/Setup/TearDown.
// --literal (one flag; several values comma-separated)
// lists tests whose definition contains that exact text: the BLIND-test check for a literal
// (a cutoff, an offset, a threshold) that appears in the changed flow.
//
// Prints, per name, the tests that mention it, then the tests that mention none.
// Matches are leads: read each hit (ped_read_document, or read on 11.17) before giving it a verdict.
// Exit codes: 0 searched (a name no test mentions is reported, not an error), or the project has no unit tests;
// 2 usage (no port, no name), NO CONNECTION, the test folder couldn't be listed, or a test flow couldn't be read
// (nothing is searched then).

import { connect, listMicroflows, readDocumentFull } from "./lib/mcp.mjs";
import { findWorkspace, readProject, parseArgs } from "./lib/workspace.mjs";
import { unitTestFolder } from "../../../lib/settings.mjs";

const { opts, rest } = parseArgs(process.argv.slice(2), ["all"]);
const project = readProject(findWorkspace());
const port = Number(opts.port || project.mcpPort);
if (!port) { console.log("usage: find-affected-tests.mjs --port <mcp port> <QualifiedName>..."); process.exit(2); }
// where the tests sit: --module/--folder, else tests.unitFolder (the starter's Core/995. Unit Tests for a
// starter-style project), else the starter's layout as a guess, said so
const where = unitTestFolder(project);
if (project.tests && project.tests.unit === false) { console.log("NO UNIT TESTS this project has none (tests.unit: false); nothing to search"); process.exit(0); }
const moduleName = opts.module || (where ? where.module : "Core");
const folder = opts.folder !== undefined && opts.folder !== true ? opts.folder : where ? where.folder : "995. Unit Tests";
if (!where && !opts.module && !opts.folder) console.log("FOLDER   tests.unitFolder isn't set; looking in Core / 995. Unit Tests (pass --module and --folder, or set it)");
const literals = typeof opts.literal === "string" ? opts.literal.split(",").map((s) => s.trim()).filter(Boolean) : [];
if (!rest.length && !literals.length) { console.log("give at least one qualified name or --literal"); process.exit(2); }

let client;
try { client = await connect(port); }
catch (e) { console.log(`NO CONNECTION on port ${port} (${e.message}): open the app in Studio Pro first.`); process.exit(2); }
let flows;
try {
  flows = (await listMicroflows(client, moduleName, folder)).filter((f) => (opts.all ? true : /^(ut_|test_)/i.test(f.name) || /^(setup|teardown)$/i.test(f.name)));
} catch (e) {
  console.log(`could not list ${moduleName} / ${folder}: ${e.message}`);
  process.exit(2);
}
console.log(`SOURCE   live model over the connection on port ${port}; ${flows.length} test microflows under ${moduleName} / ${folder}`);

const bodies = new Map();
for (const f of flows) {
  // the same object on every connection (11.17 a script, 11.12.x path by path); the body searched is its JSON text
  let read;
  try { read = await readDocumentFull(client, "Microflows$Microflow", f.qualifiedName, { depth: 8 }); }
  catch (e) { console.log(`could not read ${f.qualifiedName}: ${e.message}. Nothing was searched.`); process.exit(2); }
  const text = JSON.stringify(read.result);
  if (read.cut || /"\$stub":\s*true/.test(text)) console.log(`WARNING  ${f.qualifiedName} was not fully read at depth 8; read its stubs by path before trusting a miss`);
  bodies.set(f.qualifiedName, text);
}

// A name matches as a whole qualified name: Main.Order must not match Main.OrderLine.
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const touched = new Set();
for (const name of rest) {
  const rx = new RegExp(`(^|[^A-Za-z0-9_.])${escape(name)}($|[^A-Za-z0-9_])`);
  const hits = [...bodies].filter(([, body]) => rx.test(body)).map(([q]) => q);
  hits.forEach((h) => touched.add(h));
  console.log(`\n${name}: ${hits.length ? hits.length + " test(s)" : "no test mentions it (MISSING unless the change ships uncovered on purpose)"}`);
  for (const h of hits) console.log(`  ${h}`);
}
for (const lit of literals) {
  const hits = [...bodies].filter(([, body]) => body.includes(lit)).map(([q]) => q);
  console.log(`\nliteral "${lit}": ${hits.length ? hits.length + " test(s) contain it (possible BLIND: check the test calls the flow rather than restating the value)" : "no test contains it"}`);
  for (const h of hits) console.log(`  ${h}`);
}
if (rest.length) console.log(`\n${flows.length - touched.size} test(s) mention none of the names.`);
