// SPB-101: lists Studio Pro's automatic background git fetches (start, end, outcome) from its git log, so a module-hang
// run can be laid beside them. Studio Pro 11.12.6 writes every git process it runs to
// %LOCALAPPDATA%\Mendix\log\<version>\git\git.log.txt: "<tag>: Git process started. command used: ... fetch ...", then
// "<tag>: Git process completed successfully." or "<tag>: Git process failed with code N" with the same tag. The
// automatic fetch is the one with "Fetch-Mode:automatic". The log is shared by every Studio Pro of that version.
//   node planning/tools/fetch-log.mjs [--version 11.12.6] [--since "2026-12-10 11:40"] [--until "..."] [--log <git.log.txt>] [--json]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// a line: "2026-12-10 11:55:30.2520 TRACE Mendix.Modeler.VersionControl.Git.GitProcessRunner <5:55 PM_42789095>: ..."
const line = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?)\s+\w+\s+\S+\s+<([^>]+)>:\s?(.*)$/;
// a log time or a --since/--until ("2026-12-10 12:38", "2026-12-10T12:38:05.5") as ms, local time; NaN if it isn't one
export function ms(t) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/.exec(String(t).trim());
  if (!m) return NaN;
  const [, y, mo, d, h, mi, s = 0, f = "0"] = m;
  return new Date(+y, mo - 1, +d, +h, +mi, +s).getTime() + Number(`0.${f}`) * 1000;
}
const fatalIn = (s) => { const w = /fatal: (.*?)(?:\s+process (?:error|output):?|$)/.exec(s); return w ? w[1].trim() : null; };
// A fetch is listed when it ran at all inside [since, until]: one that started before since or ended after until is
// listed too, marked by edge. git's own output can run on over lines of its own (no time): a "fatal:" there counts.
export function fetches(text, { since = "", until = "" } = {}) {
  const lo = since ? ms(since) : -Infinity, hi = until ? ms(until) : Infinity;
  if (Number.isNaN(lo) || Number.isNaN(hi)) throw new Error(`--since/--until must be "YYYY-MM-DD HH:MM[:SS[.f]]": ${since} ${until}`);
  const open = new Map(), out = [];
  let processes = 0, last = null; // last: the fetch the line before belonged to, for a "fatal:" on a line of its own
  for (const l of text.split(/\r?\n/)) {
    const m = line.exec(l);
    if (!m) { const why = last && !last.fatal && fatalIn(l); if (why) last.fatal = why; continue; }
    const [, at, tag, rest] = m;
    const t = ms(at);
    last = null;
    if (/^Git process started\./.test(rest)) {
      if (t > hi) continue;
      if (t >= lo) processes++;
      if (/Fetch-Mode:automatic/.test(rest) && /\bfetch\b/.test(rest)) {
        last = { start: at, notes: /refs\/notes\/mx_metadata/.test(rest), fatal: fatalIn(rest) };
        open.set(tag, last);
      }
      continue;
    }
    const f = open.get(tag);
    if (!f) continue;
    last = f;
    f.fatal ??= fatalIn(rest);
    const ok = /^Git process completed successfully/.test(rest);
    const failed = /^Git process failed with code (\d+)/.exec(rest);
    if (ok || failed) {
      open.delete(tag);
      if (t < lo) { last = null; continue; } // over before the range began
      const edge = [ms(f.start) < lo && "started before --since", t > hi && "ended after --until"].filter(Boolean).join(", ") || null;
      Object.assign(f, { end: at, ok, code: failed ? Number(failed[1]) : 0, edge });
      out.push(f);
    }
  }
  // a fetch with no end line (Studio Pro stopped while it ran) that began before the range is left out once a later one
  // started: it can't be told to have run into the range
  const starts = [...out, ...open.values()].map((f) => ms(f.start));
  for (const f of open.values()) {
    const before = ms(f.start) < lo;
    if (before && starts.some((s) => s > ms(f.start))) continue;
    out.push({ ...f, end: null, ok: null, code: null, fatal: f.fatal ?? "no end line in the log", edge: before ? "started before --since" : null });
  }
  for (const f of out) if (f.ok) f.fatal = null;
  return { fetches: out.sort((a, b) => ms(a.start) - ms(b.start)), processes };
}

const cli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (cli) {
  const argv = process.argv.slice(2);
  const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv.splice(i, 2)[1] : d; };
  const version = flag("version", "11.12.6");
  const since = flag("since", ""), until = flag("until", "");
  const file = flag("log", path.join(process.env.LOCALAPPDATA, "Mendix", "log", version, "git", "git.log.txt"));
  const r = fetches(fs.readFileSync(file, "utf8"), { since, until });
  if (argv.includes("--json")) { console.log(JSON.stringify({ file, since, until, ...r }, null, 1)); process.exit(0); }
  for (const f of r.fetches) console.log(`${f.start} -> ${f.end ?? "?"}  ${f.ok ? "ok" : f.ok === false ? `exit ${f.code}: ${f.fatal}` : "unfinished"}${f.edge ? `  (${f.edge})` : ""}`);
  console.log(`${r.fetches.length} automatic fetch(es), ${r.fetches.filter((f) => f.ok === false).length} failed; ${r.processes} git process(es) in all, ${since || "start"} .. ${until || "end"} (${file})`);
}
