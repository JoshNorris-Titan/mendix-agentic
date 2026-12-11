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
export function fetches(text, { since = "", until = "" } = {}) {
  const open = new Map(), out = [];
  let processes = 0;
  for (const l of text.split(/\r?\n/)) {
    const m = line.exec(l);
    if (!m) continue;
    const [, at, tag, rest] = m;
    if (since && at < since) continue;
    if (until && at > until) continue;
    if (/^Git process started\./.test(rest)) {
      processes++;
      if (/Fetch-Mode:automatic/.test(rest) && /\bfetch\b/.test(rest)) open.set(tag, { start: at, notes: /refs\/notes\/mx_metadata/.test(rest) });
      continue;
    }
    const f = open.get(tag);
    if (!f) continue;
    const ok = /^Git process completed successfully/.test(rest);
    const failed = /^Git process failed with code (\d+)/.exec(rest);
    if (ok || failed) {
      const why = /fatal: (.*?)(?:\s+process error|$)/.exec(rest);
      out.push({ ...f, end: at, ok, code: failed ? Number(failed[1]) : 0, fatal: why ? why[1].trim() : null });
      open.delete(tag);
    }
  }
  for (const f of open.values()) out.push({ ...f, end: null, ok: null, code: null, fatal: "no end line in the range" });
  return { fetches: out.sort((a, b) => a.start.localeCompare(b.start)), processes };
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
  for (const f of r.fetches) console.log(`${f.start} -> ${f.end ?? "?"}  ${f.ok ? "ok" : f.ok === false ? `exit ${f.code}: ${f.fatal}` : "unfinished"}`);
  console.log(`${r.fetches.length} automatic fetch(es), ${r.fetches.filter((f) => f.ok === false).length} failed; ${r.processes} git process(es) in all, ${since || "start"} .. ${until || "end"} (${file})`);
}
