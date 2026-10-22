// Fixture pull (plan react-style-mirror §5 steps 3–4; M5 P3 step 2).
//
// SINCE M5 P3 THE PAGE PULL READS THE CHECKOUT ON DISK, not a running Studio Pro (D3). The disk
// reader (`src/model/`) turns `mprcontents/**\/*.mxunit` — one BSON document per model document,
// the model's LAST SAVE — into exactly the JSON `pg_read_page` returns, key order included; the
// `oracle` script re-proves that equality against a running Studio Pro (R4, and `npm run oracle`).
// So:
//   - `pages`, `snippets` and `layouts` need **no Studio Pro** (and snippets and layouts have no
//     MCP equivalent at all: `pg_read_page` takes a page name only);
//   - `domain` and `schema` still go over MCP: they are other tools (`ped_read_document`,
//     `ped_get_schema`) with a different projection, and their fixtures change only when the
//     domain model does. Both say so when they run.
//   - `--via-mcp` forces the old path for `pages`, which is the oracle's read (`npm run oracle`
//     compares the two).
//
// A disk pull is as of the last SAVE, like the MCP pull, so Ctrl+S in Studio Pro first either way.
//
//   node fixtures/pull-model.mjs pages Main.Reports Main.Customer_NewEdit
//   node fixtures/pull-model.mjs pages --all                 (every Main page)
//   node fixtures/pull-model.mjs pages --via-mcp Main.Reports
//   node fixtures/pull-model.mjs snippets --all | <Module.Snippet>…
//   node fixtures/pull-model.mjs layouts  --all | <Module.Layout>…
//   node fixtures/pull-model.mjs expr-pages Main.ConsultantDashboard   (expression-oracle source)
//   node fixtures/pull-model.mjs domain Main Administration            (MCP)
//   node fixtures/pull-model.mjs schema                                (MCP)
//
// `--out <dir>` writes the pull under another root instead of `fixtures/` (test/P3 uses it, so a
// test never rewrites a tracked file).
//
// Which Studio Pro, for the MCP commands: the instance and port come from ../mirror.config.json
// (`instance`, `mcpPort`), overridable with MIRROR_INSTANCE and MIRROR_MCP_PORT, or MCP_URL for the
// whole endpoint. Before the first read the server must prove it serves that instance
// (`/theme/web/_instance-id.scss` → `// instance: <id>`); port 7782 is bound by whichever Studio Pro
// claimed it first. Which checkout, for the disk commands: ../mirror.config.json → `checkout`, or
// MIRROR_CHECKOUT. READ-ONLY on both sides.
import { writeFileSync, readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const MIRROR_CONFIG = JSON.parse(readFileSync(join(HERE, '..', 'mirror.config.json'), 'utf8'));
const INSTANCE = process.env.MIRROR_INSTANCE || MIRROR_CONFIG.instance;
const PORT = process.env.MIRROR_MCP_PORT || MIRROR_CONFIG.mcpPort;
const URL_ = process.env.MCP_URL || `http://localhost:${PORT}/mcp`;
const READ_ONLY = new Set(['pg_read_page', 'ped_read_document', 'ped_get_schema', 'read_file', 'list_modules']);
let id = 1;

const { loadConfig } = await import(pathToFileURL(join(HERE, '..', 'src', 'config.ts')).href);
const checkout = loadConfig().checkout;

async function call(name, args) {
  if (!READ_ONLY.has(name)) throw new Error(`refusing non-read tool ${name}`);
  if (!INSTANCE || (!process.env.MCP_URL && !PORT)) {
    throw new Error('pull-model: no instance / MCP port — set mirror.config.json "instance" and "mcpPort", or MIRROR_INSTANCE and MIRROR_MCP_PORT (or MCP_URL)');
  }
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: id++, method: 'tools/call', params: { name, arguments: args } }),
  });
  const j = await r.json();
  if (j.error) throw new Error(`${name}: ${JSON.stringify(j.error)}`);
  if (j.result?.isError) throw new Error(`${name}: ${j.result.content?.[0]?.text}`);
  const text = j.result.content[0].text;
  return name === 'read_file' ? text : JSON.parse(text);
}

/** `--out <dir>` writes the pull somewhere else (a test's temp directory), instead of `fixtures/`. */
const OUT_ROOT = (() => {
  const i = process.argv.indexOf('--out');
  return i >= 0 ? process.argv[i + 1] : HERE;
})();

const write = (rel, obj) => {
  const p = join(OUT_ROOT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(obj, null, 2) + '\n');
  console.log('wrote', rel);
};

/** Appendix A's instance guard, parsed explicitly (G6: never a regex built in a template literal). */
async function instance() {
  const marker = await call('read_file', { path: '/theme/web/_instance-id.scss' });
  const line = marker.split('\n').map((l) => l.trim()).find((l) => /^\/\/\s*instance:/i.test(l)) || '';
  const served = line.replace(/^\/\/\s*instance:\s*/i, '').trim();
  if (served !== INSTANCE) throw new Error(`MCP server at ${URL_} serves instance "${served}", not "${INSTANCE}"`);
}

const countDots = (o) => JSON.stringify(o).split('"..."').length - 1;

/** The MCP page pull — kept as the oracle's read (`npm run oracle`), and `pages --via-mcp`. */
async function pagesViaMcp(names, dir = 'model') {
  await instance();
  for (const qn of names) {
    const [moduleName, pageName] = qn.split('.');
    const page = await call('pg_read_page', { moduleName, pageName, depth: 1000 });
    const dots = countDots(page);
    if (dots) throw new Error(`${qn}: ${dots} "..." nodes left at depth 1000`);
    write(`${dir}/${qn}.json`, page);
  }
}

// PED returns one level; a stub is an element with only $-keys. Expand until none remain.
const isStub = (v) => v && typeof v === 'object' && !Array.isArray(v) && v.$Type &&
  Object.keys(v).every((k) => k.startsWith('$'));

function stubs(node, path, out) {
  if (Array.isArray(node)) node.forEach((v, i) => (isStub(v) ? out.push(`${path}/${i}`) : stubs(v, `${path}/${i}`, out)));
  else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node)) isStub(v) ? out.push(`${path}/${k}`) : stubs(v, `${path}/${k}`, out);
}

function setAt(root, pointer, value) {
  const parts = pointer.split('/').slice(1);
  const last = parts.pop();
  let cur = root;
  for (const p of parts) cur = cur[p];
  cur[last] = value;
}

async function domain(mods) {
  console.log('pull-model: domain models are read over MCP (ped_read_document) — Studio Pro must be open.');
  await instance();
  for (const m of mods) {
    const read = (paths) => call('ped_read_document', { documentType: 'DomainModels$DomainModel', documentName: m, paths });
    const root = (await read(['/'])).results[0].result;
    let queue = [];
    stubs(root, '', queue);
    while (queue.length) {
      const batch = queue.splice(0, 40);
      const res = await read(batch);
      for (const { path, result } of res.results) {
        setAt(root, path, result);
        const more = [];
        stubs(result, path, more);
        queue.push(...more);
      }
    }
    write(`domain/${m}.json`, root);
  }
}

function types(node, out) {
  if (Array.isArray(node)) node.forEach((v) => types(v, out));
  else if (node && typeof node === 'object') {
    if (typeof node.$Type === 'string') out.add(node.$Type);
    Object.values(node).forEach((v) => types(v, out));
  }
}

async function schema(extra) {
  console.log('pull-model: tool schemas are read over MCP (ped_get_schema) — Studio Pro must be open.');
  await instance();
  const set = new Set(extra);
  for (const f of readdirSync(join(HERE, 'model'))) if (f.endsWith('.json')) types(JSON.parse(readFileSync(join(HERE, 'model', f), 'utf8')), set);
  const list = [...set].sort();
  const res = await call('ped_get_schema', { elementTypes: list });
  write('schema/schemas.json', res);
  write('schema/types.json', list);
}

// ------------------------------------------------------------------ the disk pull (M5 P3)

const model = await import(pathToFileURL(join(HERE, '..', 'src', 'model', 'read.ts')).href);

/** `--all` → every document of that kind in `Main`; otherwise the names given. */
function resolveNames(kind, rest) {
  const all = rest.includes('--all');
  const outAt = rest.indexOf('--out');
  // outAt is -1 without --out, and `i !== outAt + 1` then silently dropped the first name.
  const names = rest.filter((a, i) => !a.startsWith('--') && !(outAt >= 0 && i === outAt + 1));
  if (all && names.length) throw new Error('pull-model: --all takes no names');
  if (all) return kind === 'pages' ? model.listPages(checkout, 'Main') : kind === 'snippets' ? model.listSnippets(checkout) : model.listLayouts(checkout);
  if (!names.length) throw new Error(`pull-model: ${kind} needs names or --all`);
  return names;
}

function pullFromDisk(kind, rest, dir) {
  const names = resolveNames(kind, rest);
  const read = kind === 'pages' ? model.readPage : kind === 'snippets' ? model.readSnippet : model.readLayout;
  console.log(`pull-model: reading ${names.length} ${kind} from ${checkout} on disk (last save) — no Studio Pro needed.`);
  for (const qn of names) write(`${dir}/${qn}.json`, read(checkout, qn));
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'pages') {
  if (rest.includes('--via-mcp')) await pagesViaMcp(resolveNames('pages', rest.filter((a) => a !== '--via-mcp')));
  else pullFromDisk('pages', rest, 'model');
} else if (cmd === 'snippets') pullFromDisk('snippets', rest, 'snippets');
else if (cmd === 'layouts') pullFromDisk('layouts', rest, 'layouts');
else if (cmd === 'expr-pages') await pagesViaMcp(rest, 'expr');
else if (cmd === 'domain') await domain(rest);
else if (cmd === 'schema') await schema(['Pages$DataView', 'Pages$Page', ...rest]);
else throw new Error('usage: pages|snippets|layouts|expr-pages|domain|schema …');
