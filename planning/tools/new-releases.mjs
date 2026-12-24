// SPB-262: which Studio Pro releases has Mendix put out, from 11.12.2 up, and which have no row yet in the suite's version
// table (lib/studio-pro-versions.mjs)? What to do about one: planning/new-studio-pro-release.md.
//   node planning/tools/new-releases.mjs            reads Mendix's release notes, lists the releases, names the missing ones
//   node planning/tools/new-releases.mjs --quiet    only refreshes the saved answer (the `now` skill starts this one)
// Exit: 0 every release has a row; 1 some don't; 2 the list couldn't be read (never "nothing is missing").
//
// Where the list comes from, both public with no sign-in:
//   docs.mendix.com/sitemap.xml          which minor versions have a release notes page (11.19, and 12.0 once it is out)
//   raw.githubusercontent.com/mendix/docs    the same pages' source: one "## 11.12.9" heading per release, with its date.
//                                        The pages themselves are 2.5 MB each, these 15 to 75 KB.
// The Marketplace's download page wants a sign-in, and the installers' host answers for a named file but won't list them;
// so the installer is only looked for (a HEAD) for a release that is missing here.
// How it fails: any page that doesn't answer in 15 s, or no longer looks like this, fails the whole read. Half a list would
// hide a release. A release Mendix hasn't written notes for yet isn't seen.
// 12.x is outside SPB-253: said when it exists, never counted as missing.
//
// The answer is saved in .claude/state/ (not in git). `now` reads only that file, so it never waits for the network: when
// the file is over a day old it starts a refresh in the background, for the next time. The rows are looked up fresh each time.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { factsFor } from "../../plugins/mendix-agentic/lib/studio-pro-versions.mjs";

export const FROM = "11.12.2", MAJOR = 11;
const SITEMAP = "https://docs.mendix.com/sitemap.xml";
const NOTES = (minor) => `https://raw.githubusercontent.com/mendix/docs/development/content/en/docs/releasenotes/studio-pro/${MAJOR}/${minor}.md`;
export const INSTALLER = (v) => `https://artifacts.rnd.mendix.com/modelers/Mendix-${v}-Setup.exe`;
const CACHE = path.join(import.meta.dirname, "../../.claude/state/studio-pro-releases.json");
const HOUR = 3600000, RECIPE = "planning/new-studio-pro-release.md";
const cmp = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); return x[0] - y[0] || x[1] - y[1] || (x[2] ?? 0) - (y[2] ?? 0); };

// the minor versions the sitemap has a page for: ours, and later majors' for the mention
export function minorsIn(xml) {
  const all = [...new Set([...xml.matchAll(/\/releasenotes\/studio-pro\/(\d+\.\d+)\/</g)].map((m) => m[1]))].sort(cmp);
  const first = FROM.split(".").slice(0, 2).join("."), ours = all.filter((m) => +m.split(".")[0] === MAJOR && cmp(m, first) >= 0);
  if (!ours.includes(first)) throw new Error(`${SITEMAP} no longer names a release notes page for ${first}, so its layout has changed`);
  return { ours, later: all.filter((m) => +m.split(".")[0] > MAJOR) };
}
// the releases on one minor version's page; "11.0.0 General Availability" counts, a beta doesn't
export function releasesIn(md, minor) {
  const found = md.split(/^(?=## )/m).flatMap((part) => {
    const m = part.match(/^## (\d+\.\d+\.\d+)\b(.*)/);
    return m && m[1].startsWith(`${minor}.`) && !/\b(?:beta|rc|release candidate)/i.test(m[2]) ? [{ version: m[1], date: part.match(/Release date: ([^*\r\n]+)/)?.[1].trim() ?? null }] : [];
  });
  if (!found.length) throw new Error(`the release notes for ${minor} name no release, so their layout has changed`);
  return found;
}

async function get(url, fetcher, options = {}) {
  let r;
  try { r = await fetcher(url, { ...options, headers: { "User-Agent": "release-check" }, signal: AbortSignal.timeout(15000) }); }
  catch (e) { throw new Error(`${new URL(url).host} didn't answer (${e.name === "TimeoutError" ? "15 s" : e.cause?.code ?? e.message})`); }
  if (!r.ok && !options.method) throw new Error(`${url} answered ${r.status}`);
  return r;
}
export async function readReleases(fetcher = fetch) {
  const { ours, later } = minorsIn(await (await get(SITEMAP, fetcher)).text());
  const lists = await Promise.all(ours.map(async (m) => releasesIn(await (await get(NOTES(m), fetcher)).text(), m)));
  return { releases: lists.flat().filter((r) => cmp(r.version, FROM) >= 0).sort((a, b) => cmp(a.version, b.version)), later };
}

export const readCache = (file = CACHE) => { try { return JSON.parse(fs.readFileSync(file, "utf8")) ?? {}; } catch { return {}; } };
// written beside and moved over, so nobody reads half a file
export function writeCache(value, file = CACHE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}`;
  try { fs.writeFileSync(tmp, JSON.stringify(value, null, 1)); fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); }
}
export const missing = (releases, has = factsFor) => releases.map((r) => r.version).filter((v) => !has(v));

function startRefresh() {
  spawn(process.execPath, [import.meta.filename, "--quiet"], { detached: true, stdio: "ignore", windowsHide: true }).on("error", () => {}).unref();
}
// `now`'s line, or null. Nothing here waits or throws; a try that failed (offline) isn't repeated within the hour.
export function nowLine({ file = CACHE, now = Date.now(), refresh = startRefresh, has = factsFor } = {}) {
  try {
    const c = readCache(file), age = (t) => { const a = now - Date.parse(t); return a >= 0 ? a : Infinity; };
    if (age(c.read) > 24 * HOUR && age(c.tried) > HOUR) { writeCache({ ...c, tried: new Date(now).toISOString() }, file); refresh(); }
    const gone = missing(c.releases ?? [], has);
    if (!gone.length) return null;
    const which = gone.length > 4 ? `${gone.length} of them, ${gone[0]} to ${gone.at(-1)}` : gone.join(", ");
    return `Studio Pro releases with no row in the version table: ${which} (node planning/tools/new-releases.mjs; what to do: ${RECIPE})`;
  } catch { return null; }
}

async function main(argv) {
  const quiet = argv.includes("--quiet");
  if (argv.some((a) => a !== "--quiet")) { console.error("usage: node planning/tools/new-releases.mjs [--quiet]"); return 2; }
  let list;
  try { list = await readReleases(); }
  catch (e) {
    if (quiet) return 2;
    const c = readCache(), gone = missing(c.releases ?? []);
    console.error(`Couldn't read Mendix's releases: ${e.message}. Nothing is known about new ones; try again later.`);
    if (c.read) console.error(`At the last read, ${c.read.slice(0, 10)}, the newest was ${c.releases.at(-1).version}; no row in the table: ${gone.join(", ") || "none"}.`);
    return 2;
  }
  const at = new Date().toISOString(), gone = missing(list.releases);
  try { writeCache({ read: at, tried: at, ...list }); } catch (e) { if (!quiet) console.error(`(the answer couldn't be saved for the now skill: ${e.message})`); }
  if (quiet) return 0;
  const up = new Map(await Promise.all(gone.map(async (v) => [v, await get(INSTALLER(v), fetch, { method: "HEAD" }).then((r) => (r.ok ? "installer is up" : `no installer at the usual address (${r.status})`), () => "installer not checked")])));
  console.log(`Mendix's Studio Pro releases from ${FROM} up (${list.releases.length}):`);
  for (const { version, date } of list.releases) console.log(`  ${version.padEnd(9)} ${(date ?? "no date").padEnd(19)} ${up.has(version) ? `NO ROW  ${up.get(version)}` : "in the table"}`);
  console.log(gone.length ? `\nNo row in the version table: ${gone.join(", ")}\nWhat to do: ${RECIPE}` : "\nEvery one has a row in the version table.");
  if (list.later.length) console.log(`Mendix has also released ${list.later.join(", ")}. That is outside this list: give it a ticket of its own.`);
  return gone.length ? 1 : 0;
}
if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) process.exitCode = await main(process.argv.slice(2));
