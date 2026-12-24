// new-releases.mjs (SPB-262). No network: the pages are small copies of the real ones' layout.
// Run with: node --test planning/tools/new-releases.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { minorsIn, missing, nowLine, readCache, readReleases, releasesIn, writeCache } from "./new-releases.mjs";

const TOOL = path.join(import.meta.dirname, "new-releases.mjs");
const sitemap = (...minors) => ["10.24", "11.6", "11", "lts-mts", ...minors].map((m) => `<loc>https://docs.mendix.com/releasenotes/studio-pro/${m}/</loc>`).join("\n") + "\n</urlset>\n";
const notes = (...versions) => `---\ntitle: "x"\n---\n${versions.map((v) => `## ${v} {#${v.replaceAll(".", "")}}\n\n**Release date: December 9, 2026**\n\n### Fixes\n\n* As in 11.99.9.\n`).join("\n")}`;
const site = (pages) => async (url) => {
  const key = Object.keys(pages).find((k) => url.endsWith(k));
  return key ? new Response(pages[key]) : new Response("404: Not Found", { status: 404 });
};
const temp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "nr-")), "state", "r.json");

test("lists every release from 11.12.2 up in order, patches included, and a later major apart", async () => {
  const r = await readReleases(site({ "sitemap.xml": sitemap("11.13", "11.12", "11.9", "12.0"), "/11.12.md": notes("11.12.10", "11.12.9", "11.12.2", "11.12.1", "11.12.0"), "/11.13.md": notes("11.13.0") }));
  assert.deepEqual(r.releases.map((x) => x.version), ["11.12.2", "11.12.9", "11.12.10", "11.13.0"]);
  assert.equal(r.releases[0].date, "December 9, 2026");
  assert.deepEqual(r.later, ["12.0"]);
  assert.deepEqual(missing(r.releases, (v) => v === "11.12.2" || null), ["11.12.9", "11.12.10", "11.13.0"]);
});
test("a beta is no release; one with a name after its number is", () => {
  assert.deepEqual(releasesIn("## 11.19.0 General Availability {#1}\n## 11.19.0 Betas\n", "11.19"), [{ version: "11.19.0", date: null }]);
});
test("half an answer, a changed layout or no network is an error, never a shorter list", async () => {
  const pages = { "sitemap.xml": sitemap("11.12", "11.13"), "/11.12.md": notes("11.12.2") };
  await assert.rejects(readReleases(site(pages)), /11\.13\.md answered 404/);
  await assert.rejects(readReleases(site({ ...pages, "/11.13.md": "<html>sign in</html>" })), /11\.13 name no release/);
  assert.throws(() => minorsIn("</urlset>"), /layout has changed/);
  await assert.rejects(readReleases(async () => { throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } }); }), /docs\.mendix\.com didn't answer \(ENOTFOUND\)/);
});
test("the command says it couldn't read the list, and exits 2, when there is no network", () => {
  const off = `data:text/javascript,globalThis.fetch=async()=>{throw new TypeError("fetch failed")}`;
  const r = spawnSync(process.execPath, ["--import", off, TOOL], { encoding: "utf8" });
  assert.equal(r.status, 2); assert.match(r.stderr, /Couldn't read Mendix's releases/); assert.equal(r.stdout, "");
  const q = spawnSync(process.execPath, ["--import", off, TOOL, "--quiet"], { encoding: "utf8" });
  assert.deepEqual([q.status, q.stdout, q.stderr], [2, "", ""]);
});

test("a release whose heading is written another way is an error, not a release gone missing", () => {
  for (const head of ["## Version 11.12.8 {#1}", "### 11.12.8 {#1}", "## [11.12.8] {#1}", "## 11.12 {#1}", "## 11.13.0", "## 11.12.8.1", "# 11.12.8", "##  11.12.8"])
    assert.throws(() => releasesIn(`${notes("11.12.9")}\n${head}\n`, "11.12"), /heading this can't read/, head);
  assert.equal(releasesIn(`${notes("11.12.9")}\n### Fixes {#111}\n### 11.12.10 RC1\n## 11.12.10 Release Candidate\n`, "11.12").length, 1);
});
test("the sitemap: cut short is an error, a link without its last slash counts, and /12/ alone is 12.x", () => {
  assert.throws(() => minorsIn(sitemap("11.12").replace("</urlset>", "")), /cut short/);
  assert.deepEqual(minorsIn(sitemap("11.12", "11.19", "12").replace("11.19/", "11.19")), { ours: ["11.12", "11.19"], later: ["12.x"] });
  assert.deepEqual(minorsIn(sitemap("11.12", "12", "12.0")).later, ["12.0"]);
});

// the tool's saved answer sits beside its repository, so a copy of the two files gets one of its own
test("offline with a damaged saved answer: still a plain message and exit 2", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nr-")), lib = "plugins/mendix-agentic/lib/studio-pro-versions.mjs", repo = path.join(import.meta.dirname, "../..");
  for (const f of [lib, "planning/tools/new-releases.mjs"]) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.copyFileSync(path.join(repo, f), path.join(root, f)); }
  const saved = path.join(root, ".claude/state/studio-pro-releases.json"), read = "2026-12-20T00:00:00.000Z"; fs.mkdirSync(path.dirname(saved), { recursive: true });
  const run = () => spawnSync(process.execPath, ["--import", `data:text/javascript,globalThis.fetch=async()=>{throw new TypeError("fetch failed")}`, path.join(root, "planning/tools/new-releases.mjs")], { encoding: "utf8" });
  for (const bad of [{ read, releases: 5 }, { read, releases: [] }, { read }, { read: 5, releases: [{ version: "11.18.0" }] }, []]) {
    fs.writeFileSync(saved, JSON.stringify(bad)); const r = run();
    assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, /^Couldn't read Mendix's releases: .*\n$/, JSON.stringify(bad));
  }
  fs.writeFileSync(saved, JSON.stringify({ read, releases: [{ version: "11.99.0" }] }));
  const r = run(); assert.equal(r.status, 2); assert.match(r.stderr, /At the last read, 2026-12-20, the newest was 11\.99\.0; no row in the table: 11\.99\.0/);
});

const NOW = Date.parse("2026-12-23T12:00:00Z"), ago = (h) => new Date(NOW - h * 3600000).toISOString();
const line = (file, has = () => null) => { let started = 0; const text = nowLine({ file, now: NOW, has, refresh: () => { started++; } }); return { text, started }; };
test("now: one line only when a release is missing, read against the table as it is today", () => {
  const f = temp(); writeCache({ read: ago(1), tried: ago(1), releases: [{ version: "11.18.0" }, { version: "11.19.0" }], later: ["12.0"] }, f);
  const { text, started } = line(f, (v) => v === "11.18.0" || null);
  assert.match(text, /table: 11\.19\.0 \(/); assert.doesNotMatch(text, /\n|12\.0/); assert.equal(started, 0);
  assert.equal(line(f, () => ({})).text, null);
  writeCache({ read: ago(1), releases: [1, 2, 3, 4, 5].map((n) => ({ version: `11.12.${n}` })) }, f);
  assert.match(line(f).text, /5 of them, 11\.12\.1 to 11\.12\.5/);
});
test("now: an old or absent answer starts one refresh in the background, and a failed one isn't repeated within the hour", () => {
  const f = temp();
  assert.deepEqual(line(f), { text: null, started: 1 });   // never read
  assert.deepEqual(line(f), { text: null, started: 0 });   // offline: tried just now
  writeCache({ read: ago(30), tried: ago(2), releases: [{ version: "11.19.0" }] }, f);
  const r = line(f); assert.match(r.text, /11\.19\.0/); assert.equal(r.started, 1);   // the old answer still shows
  assert.equal(readCache(f).releases.length, 1);
  assert.equal(line(f).started, 0);
});
test("now: a list last read over a week ago is said, in the same one line; a day offline isn't", () => {
  const f = temp(), save = (h, version = "11.18.0") => writeCache({ read: ago(h), tried: ago(0.5), releases: [{ version }] }, f), has = (v) => v === "11.18.0" || null;
  save(30); assert.equal(line(f, has).text, null);
  save(24 * 7 - 1); assert.equal(line(f, has).text, null);
  save(24 * 8); assert.match(line(f, has).text, /^Mendix's release list was last read on 2026-12-15\b.*says why\)$/);
  save(24 * 8, "11.19.0"); assert.match(line(f, has).text, /^Studio Pro releases with no row[^\n]*11\.19\.0; Mendix's release list was last read on 2026-12-15[^\n]*$/);
  writeCache({ tried: ago(0.5), since: ago(24 * 8) }, f); assert.match(line(f).text, /never been read \(first tried 2026-12-15\)/);
  writeCache({}, f); line(f); assert.equal(readCache(f).since, ago(0));   // the first try is remembered
});
test("now: a damaged saved answer counts as none", () => {
  const f = temp(); writeCache({}, f);
  for (const bad of ["{", "null", "[]", '{"releases":5}', '{"read":5,"releases":[{"version":"11.99.0"}]}', `{"read":"${ago(1)}","releases":[{"version":"abc"},{}]}`, `{"read":"${ago(1)}","releases":[null]}`, `{"read":"${ago(1)}","releases":[]}`]) {
    fs.writeFileSync(f, bad); assert.deepEqual(line(f), { text: null, started: 1 }, bad);
  }
});
test("now: an old answer that can't be written again is still shown, and no refresh is started", () => {
  const f = temp(); writeCache({ read: ago(30), tried: ago(30), releases: [{ version: "11.19.0" }] }, f);
  fs.mkdirSync(`${f}.${process.pid}`);   // stands where the new file would be written first
  const r = line(f); assert.match(r.text, /11\.19\.0/); assert.equal(r.started, 0);
  assert.equal(line(path.join(f, "under-a-file.json")).text, null);
});
