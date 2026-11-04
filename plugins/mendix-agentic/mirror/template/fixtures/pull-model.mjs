// Fixture pull — the model → fixtures/.
//
// THE PAGE PULL READS THE CHECKOUT ON DISK, not a running Studio Pro. The disk reader
// (`src/model/`) turns `mprcontents/**\/*.mxunit` — one BSON document per model document — into
// exactly the JSON `pg_read_page` returns, key order included; `npm run oracle` re-proves that
// against a running Studio Pro. On Studio Pro 11.15 writes save themselves, so disk is the live
// model (tested 2026-10-22).
//   - `pages`, `snippets` and `layouts` need no Studio Pro (layouts and snippets have no
//     connection reader at all on 11.15).
//   - `domain` and `schema` go over the connection (`ped_read_document`, `ped_get_schema`),
//     read-only, after proving the app (src/mcp.ts → proveApp).
//   - `--via-mcp` forces the connection for `pages` (the oracle's read).
//
//   node --import tsx fixtures/pull-model.mjs pages <Module.Page>…
//   node --import tsx fixtures/pull-model.mjs pages --all          (every page of the app's modules)
//   node --import tsx fixtures/pull-model.mjs snippets --all | <Module.Snippet>…
//   node --import tsx fixtures/pull-model.mjs layouts  --all | <Module.Layout>…
//   node --import tsx fixtures/pull-model.mjs domain [<Module>…]   (connection; default: every module)
//   node --import tsx fixtures/pull-model.mjs schema               (connection)
//
// `--out <dir>` writes under another root instead of `fixtures/`, never inside the Mendix app's
// folder (src/config.ts → assertNotRealCheckout, checked before any write). Which app: the
// workspace's `.claude/mendix-project.json` (src/config.ts). READ-ONLY on both sides.
//
// The app is proven by its module set (no marker file in the checkout); `--all` and `domain`
// default to the app's modules; `--out` is only ever a folder; an 11.15 stub (`$stub: true`,
// which can carry plain keys) is expanded.
import { writeFileSync, readFileSync, readdirSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNotRealCheckout, loadConfig } from '../src/config.ts';
import { clientFor, proveApp, normalizeMcpPage } from '../src/mcp.ts';
import * as model from '../src/model/read.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const cfg = loadConfig();
const checkout = cfg.checkout;
let client;
async function mcp() {
  if (!client) {
    client = clientFor(cfg);
    await proveApp(client, cfg);
  }
  return client;
}

/** `--out <dir>` writes the pull somewhere else, instead of `fixtures/`. */
const argv = process.argv.slice(2);
const outAt = argv.indexOf('--out');
if (outAt >= 0 && (argv[outAt + 1] === undefined || argv[outAt + 1].startsWith('--'))) {
  console.error('pull-model: --out needs a folder');
  process.exit(2);
}
const OUT_ROOT = outAt >= 0 ? resolve(argv[outAt + 1]) : HERE;
assertNotRealCheckout(OUT_ROOT, cfg);
const [cmd, ...rest] = argv.filter((a, i) => !(outAt >= 0 && (i === outAt || i === outAt + 1)));

const write = (rel, obj) => {
  const p = join(OUT_ROOT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) + '\n');
  console.log('wrote', rel);
};

const countDots = (o) => JSON.stringify(o).split('"..."').length - 1;

/** The app's page modules: `mirror.modules`, else every module not from the Marketplace. */
const appModules = () => (cfg.modules.length ? [...cfg.modules] : model.listAppModules(checkout));

/** The connection page pull — the oracle's read, and `pages --via-mcp`. */
async function pagesViaMcp(names, dir = 'model') {
  const c = await mcp();
  for (const qn of names) {
    const [moduleName, ...pageName] = qn.split('.');
    const page = normalizeMcpPage(await c.json('pg_read_page', { moduleName, pageName: pageName.join('.'), depth: 1000 }));
    const dots = countDots(page);
    if (dots) throw new Error(`${qn}: ${dots} "..." nodes left at depth 1000`);
    write(`${dir}/${qn}.json`, page);
  }
}

// ped_read_document returns a few levels; a stub is `{ $Type, $stub: true, … }` on 11.15 (it may
// carry plain keys, e.g. an annotation's caption), or an element with only $-keys on 11.12.2.
const isStub = (v) =>
  v && typeof v === 'object' && !Array.isArray(v) && v.$Type && (v.$stub === true || Object.keys(v).every((k) => k.startsWith('$')));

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

/**
 * Writes fixtures/domain/index.ts: every domain model in the folder for src/data/domain.ts — the
 * modules first, then any Gate 3 proposal file (`proposed-*.json`, `{ domains: [...] }`).
 */
function writeDomainIndex(root = OUT_ROOT) {
  const dir = join(root, 'domain');
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];
  const modules = files.filter((f) => !f.startsWith('proposed-'));
  const proposals = files.filter((f) => f.startsWith('proposed-'));
  const id = (f) => f.replace(/\.json$/, '').replace(/[^A-Za-z0-9_]/g, '_');
  const lines = [
    '/**',
    ' * GENERATED by `npm run pull -- domain` / `npm run generate`: every domain model in this folder,',
    ' * for src/data/domain.ts. A `proposed-*.json` file (`{ domains: [...] }`) is a Gate 3 proposal\'s',
    ' * entities, listed after the modules. DO NOT EDIT BY HAND.',
    ' */',
    ...files.map((f) => `import ${id(f)} from "./${f}";`),
    '',
    'export const DOMAIN_MODULES: readonly unknown[] = [',
    ...modules.map((f) => `  ${id(f)},`),
    ...proposals.map((f) => `  ...(${id(f)} as unknown as { domains: unknown[] }).domains,`),
    '];',
    '',
  ];
  write('domain/index.ts', lines.join('\n'));
}

async function domain(mods) {
  console.log('pull-model: domain models are read over the Studio Pro connection (ped_read_document) — Studio Pro must be open.');
  const c = await mcp();
  const all = ((await c.json('list_modules', {})).modules ?? []).map((m) => m.moduleName).filter((m) => m !== 'System');
  const wanted = mods.length ? mods : all;
  for (const m of wanted) {
    if (!all.includes(m)) throw new Error(`pull-model: module ${m} is not in the app (${all.join(', ')})`);
    // 11.12 has no `depth` and rejects it; there the root lists elements as $-key stubs, which the
    // loop below expands like 11.15's
    const depth = (await c.argNames('ped_read_document')).has('depth') ? { depth: 8 } : {};
    const read = (paths) => c.json('ped_read_document', { documentType: 'DomainModels$DomainModel', documentName: m, paths, ...depth });
    const root = (await read(['/'])).results[0].result;
    let queue = [];
    stubs(root, '', queue);
    while (queue.length) {
      const batch = queue.splice(0, 40);
      const res = await read(batch);
      for (const { path, result, error } of res.results) {
        // a path that came back with no result would leave a hole the readers can't see
        if (result == null) throw new Error(`pull-model: ${m}${path} came back empty${error ? `: ${JSON.stringify(error)}` : ''}`);
        setAt(root, path, result);
        const more = [];
        stubs(result, path, more);
        queue.push(...more);
      }
    }
    // 11.15 leaves out a property equal to its schema default; the mirror's readers default the
    // ones they use (src/data/domain.ts). Collections it needs are made explicit here.
    root.entities ??= [];
    root.associations ??= [];
    for (const e of root.entities) e.attributes ??= [];
    // 11.15 also leaves out an object-valued property whose object has nothing but defaults, even
    // when the object's $Type IS the information: a Boolean attribute comes back with no `type`
    // at all, because `{ $Type: "DomainModels$BooleanAttributeType" }` has no other field (tested
    // on the POC, 2026-10-22). Asking for the path itself returns it, so ask.
    const missing = [];
    root.entities.forEach((e, i) =>
      e.attributes.forEach((a, j) => {
        if (!a.type) missing.push(`/entities/${i}/attributes/${j}/type`);
      }),
    );
    while (missing.length) {
      const res = await read(missing.splice(0, 40));
      for (const { path, result } of res.results) {
        if (!result || typeof result.$Type !== 'string') throw new Error(`pull-model: ${m}${path} came back without a $Type`);
        setAt(root, path, result);
      }
    }
    write(`domain/${m}.json`, root);
  }
  writeDomainIndex();
}

function types(node, out) {
  if (Array.isArray(node)) node.forEach((v) => types(v, out));
  else if (node && typeof node === 'object') {
    if (typeof node.$Type === 'string') out.add(node.$Type);
    Object.values(node).forEach((v) => types(v, out));
  }
}

async function schema(extra) {
  console.log('pull-model: tool schemas are read over the Studio Pro connection (ped_get_schema) — Studio Pro must be open.');
  const c = await mcp();
  const set = new Set(extra);
  const dir = join(HERE, 'model');
  if (existsSync(dir)) for (const f of readdirSync(dir)) if (f.endsWith('.json')) types(JSON.parse(readFileSync(join(dir, f), 'utf8')), set);
  const list = [...set].sort();
  const res = await c.json('ped_get_schema', { elementTypes: list });
  write('schema/schemas.json', res);
  write('schema/types.json', list);
}

/** `--all` → every document of that kind in the app's modules (pages) or anywhere (snippets, layouts). */
function resolveNames(kind, args) {
  const all = args.includes('--all');
  const names = args.filter((a) => !a.startsWith('--'));
  if (all && names.length) throw new Error('pull-model: --all takes no names');
  if (all) {
    if (kind === 'pages') return appModules().flatMap((m) => model.listPages(checkout, m)).concat(cfg.extraPages);
    return kind === 'snippets' ? model.listSnippets(checkout) : model.listLayouts(checkout);
  }
  if (!names.length) throw new Error(`pull-model: ${kind} needs names or --all`);
  return names;
}

function pullFromDisk(kind, args, dir) {
  const names = resolveNames(kind, args);
  const read = kind === 'pages' ? model.readPage : kind === 'snippets' ? model.readSnippet : model.readLayout;
  console.log(`pull-model: reading ${names.length} ${kind} from ${checkout} on disk — no Studio Pro needed.`);
  for (const qn of names) write(`${dir}/${qn}.json`, read(checkout, qn));
  // Starter: `--all` is the whole set, so a fixture whose document is gone from the app (deleted,
  // renamed, excluded from the project, or its module dropped from `mirror.modules`) goes too.
  if (args.includes('--all')) {
    const folder = join(OUT_ROOT, dir);
    const keep = new Set(names.map((qn) => `${qn}.json`));
    for (const f of existsSync(folder) ? readdirSync(folder) : []) {
      if (f.endsWith('.json') && !keep.has(f)) {
        unlinkSync(join(folder, f));
        console.log('removed', `${dir}/${f}`, '(no longer in the app)');
      }
    }
  }
}

if (cmd === 'pages') {
  if (rest.includes('--via-mcp')) await pagesViaMcp(resolveNames('pages', rest.filter((a) => a !== '--via-mcp')));
  else pullFromDisk('pages', rest, 'model');
} else if (cmd === 'snippets') pullFromDisk('snippets', rest, 'snippets');
else if (cmd === 'layouts') pullFromDisk('layouts', rest, 'layouts');
else if (cmd === 'expr-pages') await pagesViaMcp(rest, 'expr');
else if (cmd === 'domain') await domain(rest);
else if (cmd === 'domain-index') writeDomainIndex();
else if (cmd === 'schema') await schema(['Pages$DataView', 'Pages$Page', ...rest]);
else throw new Error('usage: pages|snippets|layouts|expr-pages|domain|domain-index|schema … [--out <dir>]');
