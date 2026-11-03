/**
 * `npm run sync [-- --json] [--oracle]` — **the first command of every piece of work.** One screen,
 * seconds not minutes: is the mirror the model right now, and is anything of mine pending?
 *
 * WHY IT EXISTS. No single command answered that. `npm run stale` printed `IN SYNC (60 page(s))`
 * while `flows:check` was failing and the fixtures were hours behind the model save — because
 * `stale` compares widget NAMES and CLASSES only, and reasons about age from `fixtures/SOURCE.md`,
 * which is hand-written and had not been updated. `npm run verify` does check nearly everything,
 * but it runs `test` and takes ~20 minutes, and it runs neither `stale` nor `seed:all --check`.
 *
 * TWO CLOCKS, and they are not the same one:
 *   the SAVE clock  (Ctrl+S) → `mprcontents/` → `seed:all`, the fixtures, the page TSX;
 *   the BUILD clock (F5)     → `deployment/` → the generated flows, the gate table, the image
 *                              table, `stale`, `css:verify`.
 * A saved-but-not-built model makes the pages right and every behaviour check a build stale. That
 * is its own state, and `sync` says so rather than calling it "out of sync".
 *
 * FRESHNESS IS READ FROM REAL MTIMES, never from `fixtures/SOURCE.md`: the `.mpr` and the newest
 * `mprcontents/` file, the newest compiled page (plus `model.mdp` and the compiled stylesheet), and
 * the newest `fixtures/model/*.json`. SOURCE.md is then CROSS-CHECKED against them and reported as
 * stale when it disagrees — it is a claim, and production code (`stale`'s `olderSide`) believes it.
 *
 * AND THE FIXTURES ARE JUDGED BY CONTENT, not by their mtime: `seed:all --check` compares them with
 * the model on disk, and that is what decides whether they are behind. An mtime alone lies in both
 * directions — a git checkout or a copy rewrites a fixture byte for byte and moves its mtime past
 * the save it is still describing.
 *
 * WHAT IT RUNS (all read-only; ~10s, against `verify`'s ~20 minutes):
 *   freshness   mtimes, plus the content evidence from `seed:all --check`
 *   pages       translator/patch/stale.ts in process — with the IN-SYNC verdict DOWNGRADED to
 *               UNKNOWN whenever the fixtures it compared do not describe the current model
 *   flows       scripts/flows.mjs --check          (child process, in parallel)
 *   fixtures    scripts/seed-all.mjs --check       (child process, in parallel)
 *   gates       src/data/gates-build.ts  in process — nothing else runs this outside `test`
 *   images      src/data/images-build.ts in process — NOTHING else runs this at all
 *   theme       theme/verify.ts (css:verify) in process
 *   pending     the general verbatim check (translator/cli.ts → `seedCheck`) over every registry
 *               page, and css:verify's own list of edited SCSS in the checkout
 *
 * PENDING LOCAL WORK IS NOT A FAILURE. An edited page TSX and an edited SCSS file are what a Gate 2
 * iteration looks like from the inside; they are reported as PENDING and do not change the exit code.
 *
 * `--oracle` also runs `scripts/oracle.mjs` (the disk reader against a running Studio Pro, ~15s).
 * Opt-in because it needs Studio Pro open. `--json` prints the result object and nothing else.
 *
 * THREE VERDICTS: IN SYNC (nothing outstanding) · PENDING (work in flight — an edited page TSX, an
 * edited SCSS file — which is what Gate 2 looks like from the inside, and says what would clear it)
 * · OUT OF SYNC (the mirror really is behind the model: re-pull or rebuild).
 *
 * Exit: 0 in sync OR pending · 1 out of sync · 2 the check could not run (usage, unreadable checkout).
 */
import { spawn } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const UI = resolve(fileURLToPath(import.meta.url), "..", "..");
const url = (...p) => pathToFileURL(join(UI, ...p)).href;
const { loadConfig } = await import(url("src", "config.ts"));
const { checkStale, staleExit } = await import(url("translator", "patch", "stale.ts"));
const { readFixtureProvenance, localTime } = await import(url("translator", "patch", "provenance.ts"));
const { seedCheck, seedCheckClass, SEED_CHECK_LABEL } = await import(url("translator", "cli.ts"));
const { MIRRORED_PAGES, HAND_BUILT_PAGES } = await import(url("translator", "patch", "pages.ts"));
const { buildGateTable, gateTableStaleness, GATES_FILE } = await import(url("src", "data", "gates-build.ts"));
const { buildImageTable, IMAGES_FILE } = await import(url("src", "data", "images-build.ts"));
const { buildNavigationTable, NAVIGATION_FILE } = await import(url("src", "data", "navigation-build.ts"));
const { readMdp } = await import(url("src", "model", "mdp.ts"));
const { verifyCss } = await import(url("theme", "verify.ts"));

const argv = process.argv.slice(2);
const json = argv.includes("--json");
const withOracle = argv.includes("--oracle");
const unknown = argv.filter((a) => a !== "--json" && a !== "--oracle");
if (unknown.length > 0) {
  console.error(`usage: npm run sync [-- --json] [--oracle]\n  unknown argument(s): ${unknown.join(", ")}`);
  process.exit(2);
}

/** Files that no check of any kind covers — pulled by hand over MCP. Named, never implied to be fine. */
const UNCHECKED = [
  ["fixtures/domain/**", "the domain models — `node fixtures/pull-model.mjs domain …` over a running Studio Pro"],
  ["fixtures/data/enumerations.json", "extracted from mprcontents by fixtures/data/extract-enumerations.mjs"],
  ["fixtures/schema/**", "`ped_get_schema` per $Type, over a running Studio Pro"],
];

// ------------------------------------------------------------------------------------ helpers

const clock = (ms) => {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

/** "2h 37m", "19m", "8s" — how far apart two times are, for a sentence. */
const gap = (a, b) => {
  const s = Math.round(Math.abs(a - b) / 1000);
  if (s < 90) return `${s}s`;
  const m = Math.round(s / 60);
  return m < 90 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
};

const mtimeOf = (file) => {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return null;
  }
};

/** The newest file directly in `dir` matching `keep`, and how many there are. */
function newestIn(dir, keep) {
  let ms = null;
  let file = null;
  let count = 0;
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return { ms: null, file: null, count: 0 };
  }
  for (const name of names) {
    if (!keep(name)) continue;
    const full = join(dir, name);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    count++;
    if (ms === null || st.mtimeMs > ms) {
      ms = st.mtimeMs;
      file = full;
    }
  }
  return { ms, file, count };
}

/** The newest file anywhere under `dir`, and how many there are. ~300ms over 2 100 model units. */
function newestUnder(dir) {
  let ms = null;
  let file = null;
  let count = 0;
  const walk = (d) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = join(d, e.name);
      if (e.isDirectory()) {
        walk(full);
        continue;
      }
      const m = mtimeOf(full);
      if (m === null) continue;
      count++;
      if (ms === null || m > ms) {
        ms = m;
        file = full;
      }
    }
  };
  walk(dir);
  return { ms, file, count };
}

/** One of this repo's own scripts, as a child process. Returns its exit code and combined output. */
function runScript(script, args) {
  return new Promise((done) => {
    const child = spawn(process.execPath, ["--import", "tsx", join(UI, "scripts", script), ...args], { cwd: UI, env: process.env });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", (err) => done({ code: 2, out: `${out}\ncould not start ${script}: ${err.message}` }));
    child.on("close", (code) => done({ code: code ?? 1, out }));
  });
}

const lines = (out) => out.split(/\r?\n/).filter((l) => l.trim().length > 0);
const firstMatch = (out, re) => lines(out).find((l) => re.test(l));

// ------------------------------------------------------------------------------------ run

let cfg;
try {
  cfg = loadConfig();
} catch (err) {
  console.error(`sync: ${err.message}`);
  process.exit(2);
}

// The two child processes go first, so they run while the in-process checks do.
const flowsRun = runScript("flows.mjs", ["--check"]);
const seedRun = runScript("seed-all.mjs", ["--check"]);
const oracleRun = withOracle ? runScript("oracle.mjs", []) : null;

// ---------------------------------------------------------------- freshness (mtimes only)

const freshness = { ok: true, states: [], problems: [] };
try {
  const mprName = readFileSync(join(cfg.checkout, "mprcontents", "mprname"), "utf8").trim();
  const mprMs = mtimeOf(join(cfg.checkout, mprName));
  const units = newestUnder(join(cfg.checkout, "mprcontents"));
  if (mprMs === null || units.ms === null) throw new Error(`no readable model in ${cfg.checkout} (mprcontents/${mprName})`);
  freshness.model = { ms: Math.max(mprMs, units.ms), mpr: { file: mprName, ms: mprMs }, units: { ms: units.ms, count: units.count } };

  const compiled = newestIn(join(cfg.deploymentWeb, "pages"), (f) => f.endsWith(".js"));
  const mdp = mtimeOf(join(cfg.checkout, "deployment", "model", "model.mdp"));
  const css = mtimeOf(join(cfg.checkout, "theme-cache", "web", "theme.compiled.css"));
  const buildMs = Math.max(...[compiled.ms, mdp, css].filter((x) => x !== null), 0) || null;
  if (buildMs === null) throw new Error(`no build in ${cfg.checkout}/deployment (has the checkout ever been built with F5?)`);
  freshness.build = { ms: buildMs, pages: { ms: compiled.ms, count: compiled.count }, mdp, css };

  const fixtures = newestIn(join(UI, "fixtures", "model"), (f) => f.endsWith(".json"));
  if (fixtures.ms === null) throw new Error("fixtures/model/ holds no *.json — nothing has been pulled");
  freshness.fixtures = { ms: fixtures.ms, count: fixtures.count, file: fixtures.file };

  const prov = readFixtureProvenance(UI);
  const at = (s) => {
    try {
      return s === undefined ? null : localTime(s).getTime();
    } catch {
      return null;
    }
  };
  freshness.recorded = { mprMtime: prov.mprMtime ?? null, build: prov.compiledPages ?? null, problems: prov.problems };

  // 1. the save/build skew — nothing else in the build checks it.
  if (freshness.model.ms > freshness.build.ms + 1000) {
    freshness.states.push({ level: "STALE", what: "build", say: `SAVED BUT NOT BUILT — the model was saved ${gap(freshness.model.ms, freshness.build.ms)} after the last build, so the flows, the gate table, the image table, \`stale\` and \`css:verify\` are all a build behind. Press F5 in Studio Pro.` });
  } else {
    freshness.states.push({ level: "OK", what: "build", say: `built ${gap(freshness.build.ms, freshness.model.ms)} after the save — F5 has run since Ctrl+S.` });
  }

  // 2. the fixtures against the save. The mtime says which side MOVED; `seed:all --check` proves it
  //    by CONTENT and wins, because a file can be rewritten byte-identically (a git checkout, a
  //    copy) and carry a new mtime while its content is a save behind. Filled in after the child.
  freshness.states.push({ level: "PENDING", what: "fixtures", say: "" });

  // 3. fixtures/SOURCE.md is hand-written and `stale` reasons from it. Is its claim true?
  //
  //    THE CLAIM THAT MATTERS IS THE SAVE, not the hour the pull was run. `stale`'s `olderSide`
  //    asks which model state the fixtures describe, and the table answers it with the `.mpr`
  //    mtime — so the table is wrong when it names a DIFFERENT save from the one on disk, and
  //    right when it names the same one, however long after that save the pull was taken. Judging
  //    it by "fixtures newer than the recorded build" instead reported a correct table as stale
  //    every time a save was pulled the next day (2026-09-17), and the noise is what makes a real
  //    STALE easy to wave past.
  const recordedBuiltTo = at(prov.compiledPages?.to);
  const recordedSave = at(prov.mprMtime);
  const realSave = freshness.model.mpr.ms;
  if (prov.problems.length > 0) {
    freshness.states.push({ level: "STALE", what: "SOURCE.md", say: `fixtures/SOURCE.md does not parse: ${prov.problems.join("; ")}. \`stale\`'s "which side is older" reads this file — fix the table.` });
  } else if (recordedSave === null || Math.abs(recordedSave - realSave) > 1000) {
    freshness.states.push({ level: "STALE", what: "SOURCE.md", say: `fixtures/SOURCE.md describes a different save from the one on disk: it claims ${prov.mprMtime ?? "no save"}, the model was saved ${clock(realSave)}. \`stale\` believes this table — update it with the real pull.` });
  } else if (recordedBuiltTo !== null && freshness.fixtures.ms > recordedBuiltTo + 1000) {
    freshness.states.push({ level: "OK", what: "SOURCE.md", say: `fixtures/SOURCE.md's table names the save on disk (${prov.mprMtime}); the pull was taken ${gap(freshness.fixtures.ms, recordedBuiltTo)} after that build, which is a late pull of the same save, not a stale table.` });
  } else {
    freshness.states.push({ level: "OK", what: "SOURCE.md", say: `fixtures/SOURCE.md's table matches the fixtures on disk.` });
  }
} catch (err) {
  freshness.ok = false;
  freshness.problems.push(err.message);
}

// ---------------------------------------------------------------- gates + images (build-stale tables)

const gates = { verdict: "ERROR", say: "" };
try {
  const table = buildGateTable(cfg.checkout);
  const current = JSON.parse(readFileSync(GATES_FILE, "utf8"));
  const same = JSON.stringify(current.gates) === JSON.stringify(table.gates) && JSON.stringify(current.actions) === JSON.stringify(table.actions);
  const st = gateTableStaleness(current, cfg.checkout);
  gates.verdict = same ? "OK" : "STALE";
  gates.say = same
    ? `fixtures/data/gates.json matches the build (${Object.keys(table.gates).length} gates)${st.stale ? `; ${st.changed.length + st.added.length + st.removed.length} compiled file(s) have changed since it was built, with no effect on the gates` : ""}.`
    : `fixtures/data/gates.json is OUT OF DATE (${Object.keys(current.gates).length} gates recorded, ${Object.keys(table.gates).length} in the build; ${st.changed.length + st.added.length + st.removed.length} compiled file(s) changed since it was built) — rebuild: node --import tsx src/data/gates-build.ts`;
} catch (err) {
  gates.say = `could not check fixtures/data/gates.json: ${err.message}`;
}

const images = { verdict: "ERROR", say: "" };
try {
  const table = buildImageTable(cfg.checkout);
  const current = JSON.parse(readFileSync(IMAGES_FILE, "utf8"));
  const same = JSON.stringify(current.images) === JSON.stringify(table.images);
  // The file also records the image folder's mtime, which moves on every build: a byte difference
  // with an identical table is cosmetic and says so, rather than reading as a staleness.
  const byteSame = readFileSync(IMAGES_FILE, "utf8") === `${JSON.stringify(table, null, 2)}\n`;
  images.verdict = same ? "OK" : "STALE";
  images.say = same
    ? `fixtures/data/images.json matches the build (${Object.keys(table.images).length} static images)${byteSame ? "" : "; only its recorded source mtime is behind, which is cosmetic — node --import tsx src/data/images-build.ts refreshes it"}.`
    : `fixtures/data/images.json is OUT OF DATE (${Object.keys(current.images ?? {}).length} images recorded, ${Object.keys(table.images).length} in the build) — rebuild: node --import tsx src/data/images-build.ts`;
} catch (err) {
  images.say = `could not check fixtures/data/images.json: ${err.message}`;
}

// ---------------------------------------------------------------- navigation (where `/` opens)

// The third BUILD-clock table, checked exactly as the two above are. Without this row the mirror
// can open `/` on a page the navigation profile stopped naming, and land every sign-in on the wrong
// dashboard, while `sync` reports everything current — which is the one thing this command is for.
const navigation = { verdict: "ERROR", say: "" };
try {
  const table = buildNavigationTable(readMdp(cfg));
  const text = `${JSON.stringify(table, null, 2)}
`;
  const current = readFileSync(NAVIGATION_FILE, "utf8");
  const roles = Object.keys(table.roleHomes).length;
  navigation.verdict = current === text ? "OK" : "STALE";
  navigation.say =
    current === text
      ? `fixtures/data/navigation.json matches the build (home ${JSON.stringify(table.home)}, ${roles} role home page(s)).`
      : `fixtures/data/navigation.json is OUT OF DATE (the build says home ${JSON.stringify(table.home)}, ${roles} role home page(s)) — rebuild: node --import tsx src/data/navigation-build.ts`;
} catch (err) {
  navigation.say = `could not check fixtures/data/navigation.json: ${err.message}`;
}

// ---------------------------------------------------------------- theme (css:verify)

const theme = { verdict: "ERROR", say: "", edited: [] };
try {
  const r = await verifyCss(cfg);
  theme.status = r.status;
  // CHANGED is an SCSS edit pending F5 — Lane A design work, not a fault. It belongs in PENDING.
  theme.verdict = r.status === "PASS" ? "OK" : r.status === "CHANGED" ? "PENDING" : "STALE";
  theme.say = `css:verify ${r.status} — ${r.message}`;
  theme.edited = [...r.changed.map((f) => ({ ...f, how: f.deleted ? "deleted" : "edited" })), ...r.touched.map((f) => ({ ...f, how: "touched (the compile still reproduces Studio Pro's stylesheet)" }))];
} catch (err) {
  theme.say = `could not run css:verify: ${err.message}`;
}

// ---------------------------------------------------------------- pending page TSX

// Classified by translator/cli.ts → seedCheckClass, the SAME function `npm run seed:check` and
// `npm run seed:all`'s guard use, so the three commands cannot label a page differently.
const pending = { pages: [], mirrorOnly: [], errors: [] };
try {
  for (const r of seedCheck(UI, cfg.checkout, MIRRORED_PAGES.map((p) => p.name))) {
    const cls = seedCheckClass(r);
    if (cls === "cannot-check") pending.errors.push(r);
    else if (cls === "mirror-only") pending.mirrorOnly.push(r);
    else if (cls === "edited") pending.pages.push({ ...r, byDesign: HAND_BUILT_PAGES[r.page] ?? null });
  }
} catch (err) {
  pending.errors.push({ page: "(all)", error: err.message });
}
/** The edits that are somebody's pending work, as opposed to the pages that are hand-built by design. */
const yours = pending.pages.filter((p) => !p.byDesign);

// ---------------------------------------------------------------- the two child processes

/** A child script's own summary line, with the fix appended only when it does not already say it. */
const withFix = (say, fix) => `${say.replace(/[:\s]+$/, "")}${say.includes(fix) ? "" : ` — ${fix}`}`;

const flowsResult = await flowsRun;
const flows = { verdict: flowsResult.code === 0 ? "OK" : "STALE", exitCode: flowsResult.code };
flows.say = firstMatch(flowsResult.out, /^flows: (SAME|FAIL)/) ?? `flows:check exited ${flowsResult.code}`;
flows.detail = lines(flowsResult.out).filter((l) => /^ {2}src\/flows\/generated\//.test(l)).slice(0, 5);
if (flows.verdict !== "OK") flows.say = withFix(flows.say, "npm run flows:generate");

const seedResult = await seedRun;
// PENDING, NOT STALE, when every difference is a hand-edited page. `seed:all --check` classifies
// each differing file with the SAME function the clobber guard uses and ends on a machine verdict
// line; this reads that line rather than the exit code, because exit 1 covers both. Its absence
// means seed:all did not finish, which stays STALE — a check that did not run never pends.
const seedVerdict = /^seed:all: VERDICT stale=(\d+) pending=(\d+)$/m.exec(seedResult.out);
const fixtures = { verdict: "STALE", exitCode: seedResult.code };
if (seedResult.code === 0) fixtures.verdict = "OK";
else if (seedVerdict && Number(seedVerdict[1]) === 0 && Number(seedVerdict[2]) > 0) fixtures.verdict = "PENDING";
fixtures.say = firstMatch(seedResult.out, /^seed:all: (?!VERDICT)/) ?? `seed:all --check exited ${seedResult.code}`;
fixtures.detail = lines(seedResult.out).filter((l) => /^ {2}\S/.test(l)).slice(0, 8);
if (fixtures.verdict === "PENDING") fixtures.say = `${fixtures.say} — all of them hand-edited page TSX, which is Gate 2 work in flight, not staleness. \`npm run port -- <Page>\` clears it`;
else if (fixtures.verdict !== "OK") fixtures.say = withFix(fixtures.say, "npm run seed:all");

const oracleResult = oracleRun ? await oracleRun : null;
const oracle = oracleResult
  ? { verdict: oracleResult.code === 0 ? "OK" : "STALE", exitCode: oracleResult.code, say: firstMatch(oracleResult.out, /^oracle: /) ?? `oracle exited ${oracleResult.code}` }
  : { verdict: "NOT RUN", say: "the disk reader against a running Studio Pro — opt in with `npm run sync -- --oracle` (needs Studio Pro open)" };

// ------------------------------------------------- freshness of the fixtures: CONTENT beats mtime

/** The fixtures `seed:all --check` found to differ from the model on disk — proof, not a heuristic. */
const driftedFixtures = lines(seedResult.out)
  .map((l) => /^\s+(fixtures\/model\/\S+\.json)/.exec(l)?.[1])
  .filter((x) => x !== undefined);

{
  const state = freshness.states?.find((s) => s.what === "fixtures");
  const byMtime = freshness.model && freshness.fixtures && freshness.model.ms > freshness.fixtures.ms + 1000;
  if (state && driftedFixtures.length > 0) {
    state.level = "STALE";
    state.say =
      `the FIXTURES are the older side: ${driftedFixtures.length} ${driftedFixtures.length === 1 ? "differs" : "differ"} from the model on disk (${driftedFixtures.slice(0, 3).join(", ")}${driftedFixtures.length > 3 ? ", …" : ""}) — Ctrl+S in Studio Pro, then \`npm run seed:all\`.` +
      (byMtime ? "" : " Their mtimes are NEWER than the save, so only the content check catches this: a byte-identical rewrite (a git checkout, a copy) moves the mtime without moving the content.");
  } else if (state && byMtime) {
    state.level = "STALE";
    state.say = `the FIXTURES are ${gap(freshness.model.ms, freshness.fixtures.ms)} older than the model save, though every one of them still matches the model on disk — Ctrl+S in Studio Pro, then \`npm run seed:all\` if you have saved since.`;
  } else if (state) {
    state.level = "OK";
    state.say = "every fixtures/model/*.json matches the model on disk (`seed:all --check`), and none predates the save.";
  }
  freshness.ok = (freshness.states ?? []).every((s) => s.level === "OK") && freshness.problems.length === 0;
}
const fixturesBehindModel = freshness.states?.some((s) => s.what === "fixtures" && s.level === "STALE") ?? true;

// ---------------------------------------------------------------- pages (stale, downgraded)

const pages = { verdict: "ERROR", say: "", detail: [] };
try {
  const report = checkStale(cfg);
  const code = staleExit(report);
  const notInSync = report.pages.filter((p) => p.status !== "in-sync");
  pages.checked = report.pages.length;
  pages.staleExit = code;
  if (code === 2) {
    pages.verdict = "CANNOT CHECK";
    pages.say = `${notInSync.length} of ${report.pages.length} page(s) cannot be checked — run \`npm run stale\` for the reason on each.`;
  } else if (code === 1) {
    pages.verdict = "STALE";
    pages.say = `${notInSync.length} of ${report.pages.length} page(s) DIFFER between the fixtures and the compiled build — \`npm run stale\` names the widgets.`;
  } else if (fixturesBehindModel) {
    // The bug this command exists for: `stale` compares the fixtures with the compiled build. When
    // the fixtures do not describe the current model, agreeing with the build proves nothing about
    // the model — and "IN SYNC (60 pages)" reads as a clean bill of health.
    pages.verdict = "UNKNOWN";
    pages.say = `\`stale\` says IN SYNC (${report.pages.length} pages), but it compares widget NAMES and CLASSES ONLY, against fixtures that do not describe the current model (see FRESHNESS). That is "no name or class difference", not "in sync" — re-pull (\`npm run seed:all\`) before believing it.`;
  } else {
    pages.verdict = "OK";
    pages.say = `${report.pages.length} page(s): widget names and classes identical in the fixtures and the compiled build (only names and classes are compared).`;
  }
  pages.detail = notInSync.slice(0, 5).map((p) => `${p.page} ${p.status === "differs" ? `DIFFERS (${p.widgets.length} widget(s))` : `CANNOT CHECK — ${p.problems[0] ?? "?"}`}`);
} catch (err) {
  pages.say = `could not run the page check: ${err.message}`;
}

// ---------------------------------------------------------------- the verdict

const sections = [
  ["freshness", freshness.ok ? "OK" : "STALE"],
  ["pages", pages.verdict],
  ["flows", flows.verdict],
  ["fixtures", fixtures.verdict],
  ["gates", gates.verdict],
  ["images", images.verdict],
  ["navigation", navigation.verdict],
  ["theme", theme.verdict],
  ...(oracleResult ? [["oracle", oracle.verdict]] : []),
];
const bad = sections.filter(([, v]) => v !== "OK" && v !== "PENDING" && v !== "NOT RUN");
const errored = sections.some(([, v]) => v === "ERROR") || freshness.problems.length > 0;
const pendingCount = yours.length + theme.edited.length;
const pendingSections = sections.filter(([, v]) => v === "PENDING").map(([name]) => name);
const exitCode = errored ? 2 : bad.length > 0 ? 1 : 0;
// THREE VERDICTS, NOT TWO (2026-09-18, docs/mirror-simplification.md Tier 2). PENDING exits 0: an
// edited page TSX, an edited SCSS file and a fixture check whose only differences are hand-edited
// pages are what a Gate 2 iteration looks like from the inside. Calling that OUT OF SYNC made the
// normal in-progress state read as failure, and a verdict that is red during the work it describes
// is a verdict nobody reads. OUT OF SYNC is now only ever something a re-pull or a rebuild fixes.
const verdict = errored ? "CANNOT TELL" : bad.length > 0 ? "OUT OF SYNC" : pendingSections.length + pendingCount > 0 ? "PENDING" : "IN SYNC";
/** What would clear each pending thing — the line's whole point. */
const clears = [
  yours.length > 0 ? `${yours.length} hand-edited page TSX: npm run port -- <Page>, then Josh's Ctrl+S and npm run seed:all` : null,
  theme.edited.length > 0 ? `${theme.edited.length} edited SCSS file(s) in the checkout: Josh's F5 in Studio Pro, or revert them` : null,
].filter((x) => x !== null);

const result = {
  schema: 1,
  checkedAt: new Date().toISOString(),
  checkout: cfg.checkout,
  checkoutOverridden: cfg.checkoutOverridden,
  instance: cfg.instance,
  freshness,
  pages,
  flows,
  fixtures,
  gates,
  images,
  theme,
  pending: { ...pending, yours: yours.map((p) => p.page) },
  oracle,
  unchecked: UNCHECKED.map(([path, how]) => ({ path, how })),
  verdict,
  exitCode,
};

if (json) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(exitCode);
}

// ---------------------------------------------------------------- one screen

const out = [];
out.push(`sync: ${cfg.checkout} (instance ${cfg.instance}${cfg.checkoutOverridden ? `, ${cfg.checkoutOverrideEnv}` : ""}) — ${clock(Date.now())}`);
out.push("");
out.push("FRESHNESS  (real mtimes — fixtures/SOURCE.md is cross-checked, not believed)");
if (freshness.model) out.push(`  model saved       ${clock(freshness.model.ms)}   ${freshness.model.mpr.file}; newest of ${freshness.model.units.count} mprcontents/ files ${clock(freshness.model.units.ms).slice(11)}`);
// The headline is the NEWEST of the three, so each part prints its own time beside it: a build can
// refresh model.mdp, the stylesheet and dist/pages/ and leave deployment/web/pages/ — the tree the
// mirror reads — at an earlier one, and attributing the headline to the pages hides exactly that.
if (freshness.build)
  out.push(
    `  compiled build    ${clock(freshness.build.ms)}   newest of: ${freshness.build.pages.count} deployment/web/pages/*.js ${freshness.build.pages.ms ? clock(freshness.build.pages.ms).slice(11) : "—"}${freshness.build.mdp ? `; model.mdp ${clock(freshness.build.mdp).slice(11)}` : ""}${freshness.build.css ? `; theme.compiled.css ${clock(freshness.build.css).slice(11)}` : ""}`,
  );
if (freshness.fixtures) out.push(`  fixtures written  ${clock(freshness.fixtures.ms)}   newest of ${freshness.fixtures.count} fixtures/model/*.json`);
if (freshness.recorded?.mprMtime) out.push(`  SOURCE.md says    ${freshness.recorded.mprMtime}   pulled from that save${freshness.recorded.build ? `, built ${freshness.recorded.build.from.slice(11)}–${freshness.recorded.build.to.slice(11)}` : ""}`);
for (const s of freshness.states ?? []) out.push(`  ${s.level.padEnd(7)} ${s.say}`);
for (const p of freshness.problems) out.push(`  ERROR   ${p}`);
out.push("");

const row = (label, section) => {
  out.push(`${label.padEnd(10)} ${String(section.verdict).padEnd(12)} ${section.say}`);
  for (const d of section.detail ?? []) out.push(`${" ".repeat(24)}${d.trim()}`);
};
row("PAGES", pages);
row("FLOWS", flows);
row("FIXTURES", fixtures);
row("GATES", gates);
row("IMAGES", images);
row("NAVIGATION", navigation);
row("THEME", theme);
if (oracleResult) row("ORACLE", oracle);
out.push("");

out.push("PENDING LOCAL WORK  (not a failure — this is what a Gate 2 iteration looks like)");
if (pending.pages.length === 0) out.push(`  page TSX edited: none — all ${MIRRORED_PAGES.length} mirrored pages are verbatim seed output of their own fixture`);
else {
  out.push(`  page TSX ${SEED_CHECK_LABEL.edited} (differs from seed(its own fixture)) — ${pending.pages.length}, ${yours.length} of them yours:`);
  const w = Math.max(...pending.pages.map((p) => p.page.length));
  const wf = Math.max(...pending.pages.map((p) => p.file.length));
  for (const p of pending.pages) out.push(`    ${p.page.padEnd(w)}  ${p.file.padEnd(wf)}  first difference at line ${p.line}${p.byDesign ? `  [hand-built by design: ${p.byDesign}]` : ""}`);
  if (yours.length > 0) out.push(`    see one:  npm run reconcile -- ${yours[0].page}`);
}
for (const p of pending.mirrorOnly) {
  out.push(`  ${p.page} is ${SEED_CHECK_LABEL["mirror-only"]}: seed output plus a mirror-only prop (DIVERGENCES C14/E2) — a registered divergence, not an edit, and seed:all never rewrites it`);
}
if (theme.edited.length === 0) out.push("  SCSS edited in the checkout: none");
else {
  out.push(`  SCSS edited in the checkout since Studio Pro last compiled — ${theme.edited.length}:`);
  for (const f of theme.edited.slice(0, 8)) out.push(`    ${f.path}  ${f.how}`);
}
for (const e of pending.errors) out.push(`  ${SEED_CHECK_LABEL["cannot-check"]} ${e.page}: ${e.error}`);
out.push("");

out.push("NOT CHECKED BY ANYTHING  (pulled by hand; no machine check exists — re-pull when the model moves)");
for (const [path, how] of UNCHECKED) out.push(`  ${path.padEnd(32)} ${how}`);
out.push("");

const failing = bad.map(([name]) => name).join(", ");
out.push(`VERDICT  ${verdict}${failing ? ` — ${failing}` : ""}${pendingSections.length ? ` — pending: ${pendingSections.join(", ")}` : ""}.${pendingCount ? `  ${yours.length} page(s) and ${theme.edited.length} SCSS file(s) pending locally (fine).` : ""}`);
for (const c of clears) out.push(`         clears with  ${c}`);
if (verdict === "PENDING") out.push("         PENDING exits 0: nothing is out of sync with the model, there is work in flight. OUT OF SYNC is the one that needs a re-pull or a rebuild.");
console.log(out.join("\n"));
process.exit(exitCode);
