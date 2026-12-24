// SPB-256: how prove-version.mjs records what it finds. No Studio Pro here, so it can be tested on its own.
// Every check a part declares ends as exactly one of:
//   pass          tried, and what came back was compared with what was wanted
//   fail          tried, and it didn't do what was wanted
//   not possible  Studio Pro said it can't (the connection has no such tool, or refused the document type)
//   not run       nothing was learnt: something before it failed, the part broke off, or it was never reached
// Only `pass` counts as working. A declared check with no answer is "not run", never left out.
import fs from "node:fs";
import { VERSIONS } from "../../../plugins/mendix-agentic/lib/studio-pro-versions.mjs";

export const RESULTS = ["pass", "fail", "not possible", "not run"];
export class NotPossible extends Error {}   // throw with Studio Pro's own words
export class Refused extends Error {}       // Studio Pro answered a call, and the answer was no (never a timeout or a lost connection)
export class NotRun extends Error {}        // throw with why it couldn't be tried
const short = (s, n = 1500) => { const t = String(s ?? "").trim(); return t.length > n ? `${t.slice(0, n)}...` : t; };

// Runs one part. part: { id, title, checks: { <id>: "what it proves" }, run(ctx, check) }.
// check(id, fn): fn returns { said, fact, value } or nothing for a pass, or throws. An assert is a fail; NotPossible and
// NotRun are those; anything else thrown is a fail too, with its message, since the check was being tried.
// check() returns the value, or undefined when it didn't pass, so a later check can say it had nothing to work on.
export async function runPart(part, ctx, now = () => new Date().toISOString()) {
  if (ctx?.s) ctx.s.part = part.id;   // for a timeout's message (session.mjs raw)
  const rec = { id: part.id, title: part.title, started: now(), checks: {}, facts: {} };
  // the broken thing used outside a check is setup: every later check in the part rests on it
  const faked = () => ctx?.s?.faked ?? 0; let seen = faked(), setup = false; const outside = () => (setup ||= faked() > seen);
  const put = (id, result, said, more = {}) => { rec.checks[id] = { what: part.checks[id], result, said: short(said), ...more }; };
  const check = async (id, fn) => {
    if (!Object.hasOwn(part.checks, id)) throw new Error(`part ${part.id} has no check '${id}'`);
    if (rec.checks[id]) throw new Error(`part ${part.id} ran '${id}' twice`);
    const onSetup = outside(), t0 = Date.now(), used = faked(), ms = () => ({ seconds: Math.round((Date.now() - t0) / 100) / 10, ...(faked() > used && { usedBroken: true }), ...(onSetup && { setupBroken: true }) });
    try {
      const r = (await fn()) ?? {};
      put(id, "pass", r.said, ms());
      Object.assign(rec.facts, r.facts);
      return r.value ?? true;
    } catch (e) {
      // Studio Pro gone in the middle: nothing was learnt about this check or the ones after it
      if (ctx?.gone?.()) { put(id, "not run", `Studio Pro stopped during this: ${e.message}`, ms()); throw new Error("Studio Pro isn't running any more"); }
      put(id, e instanceof NotPossible ? "not possible" : e instanceof NotRun ? "not run" : "fail", e.message, ms());
      Object.assign(rec.facts, e.facts);
      return undefined;
    } finally { seen = faked(); ctx?.log?.(`  ${rec.checks[id].result.padEnd(12)} ${part.id}/${id}${rec.checks[id].result === "pass" ? "" : `: ${rec.checks[id].said.split("\n")[0].slice(0, 300)}`}`); }
  };
  try { await part.run(ctx, check); }
  catch (e) { if (outside() && !ctx?.gone?.()) rec.usedBroken = true; rec.error = short(e.stack ?? e.message); ctx?.log?.(`  part ${part.id} broke off: ${e.message}`); }
  for (const id of Object.keys(part.checks)) if (!rec.checks[id]) put(id, "not run", rec.error ? `the part broke off: ${rec.error.split("\n")[0]}` : "never reached");
  rec.finished = now();
  return rec;
}

export const count = (run) => {
  const n = Object.fromEntries(RESULTS.map((r) => [r, 0]));
  for (const p of Object.values(run.parts)) for (const c of Object.values(p.checks)) n[c.result]++;
  return n;
};
// a run broken on purpose: which checks used the broken thing and failed over it, and which used it and passed all the same.
// A fail that had nothing to do with it doesn't count as noticing, nor does a part that broke off for another reason.
export function noticed(run) {
  const at = Object.values(run.parts).flatMap((p) => [...Object.entries(p.checks).filter(([, c]) => c.usedBroken || (c.setupBroken && c.result === "fail")).map(([k, c]) => ({ what: `${p.id}/${k}`, result: c.result })), ...(p.usedBroken && p.error ? [{ what: p.id, result: "fail" }] : [])]);
  return { failed: at.filter((x) => x.result === "fail").map((x) => x.what), passed: at.filter((x) => x.result === "pass").map((x) => x.what) };
}
export const reset = (p) => ({ id: p.id, title: p.title, facts: {}, checks: Object.fromEntries(Object.entries(p.checks).map(([k, what]) => [k, { what, result: "not run", said: "not reached in this run" }])) });
// a part is settled when every check in it was tried; the others are what --resume runs again
export const settled = (p) => !!p?.finished && !p.error && Object.values(p.checks).every((c) => c.result !== "not run");

// The row this run supports for studio-pro-versions.mjs: null for each fact it didn't learn, and what differs from the
// row that's there. Suggestion only; a person puts it in.
export const NOT_HERE = { handsOff: "SPB-278's run", moduleUpdate: "marketplace-update's own proof (it needs the Marketplace)" };
// (an entry holds only for what it was written about: a fail whose words, or a fact whose value, match)
// Differences and fails on the versions this was checked against that have been looked into (SPB-256). They are only named
// in the report: the result and the exit code stay as they are, and anything not listed here still needs explaining.
export const EXPLAINED = {
  "11.12.2": { sideBySide: { value: true, why: "the table's false means nobody had tried it, not that it can't. Two test apps ran side by side here, each on its own port. SPB-261 is the ticket that turns it on, after its own proof through the suite's launchers" } },
  "11.12.6": { "clash/combine": { match: /the rebase didn't finish in time[\s\S]*ARE committed locally/, why: "what a known gap in the suite looks like, one that comes and goes (run the part again to tell it from anything new): Studio Pro cleans its git store every 10th commit, and while that runs the press on \"Push without testing\" closes the window and pushes nothing; the suite then waits 5 minutes and blames the rebase. The work is safe: combined here, not pushed. Its ticket is SPB-294" } },
  "11.15.0": { directCommit: { value: true, why: "the table's false is SPB-074's: the call sat behind a version-control Sign In box nobody answered until the connection's 30 s limit. This run declines that box, and then the commit lands. The table stays false: a project's session doesn't answer the box" } },
  "11.17.0": { "nanoflows/there": { match: /no App Explorer rows/, why: "a real gap in the suite, not in the test: 11.17's App Explorer names its rows \"Expand X X\", and convert-ui.ps1 looks for \"App 'X'\"; it was never tried there (tested-limits.md). Its ticket is SPB-292" } },
  "11.18.0": { "nanoflows/there": { match: /no App Explorer rows/, why: "11.17's gap (SPB-292), and it matters less here: 11.18 makes and changes nanoflows over the connection (design/nanoflow), so only turning an existing flow into the other kind waits for it" } },
};
export const explain = (run) => {
  const e = EXPLAINED[run.version] ?? {}, d = suggestRow(run).differs.map((x) => ({ what: x.fact, why: e[x.fact]?.value === x.run ? e[x.fact].why : null }));
  const failed = Object.values(run.parts).flatMap((p) => Object.entries(p.checks).filter(([, c]) => c.result === "fail").map(([k, c]) => ({ what: `${p.id}/${k}`, why: e[`${p.id}/${k}`]?.match?.test(c.said) ? e[`${p.id}/${k}`].why : null })));
  return [...d, ...failed];
};
export function suggestRow(run) {
  const facts = Object.assign({}, ...Object.values(run.parts).map((p) => p.facts));
  const names = Object.keys(VERSIONS["11.17.0"]).filter((n) => n !== "evidence");
  const row = Object.fromEntries(names.map((n) => [n, facts[n] ?? null]));
  const have = VERSIONS[run.version];
  const differs = have ? names.filter((n) => Object.hasOwn(facts, n) && JSON.stringify(facts[n]) !== JSON.stringify(have[n])).map((n) => ({ fact: n, table: have[n], run: facts[n] })) : [];
  const unknown = names.filter((n) => !Object.hasOwn(facts, n) && !(have && have[n] === null));
  return { row, differs, unknown: unknown.map((n) => (NOT_HERE[n] ? `${n} (${NOT_HERE[n]})` : n)), inTable: !!have };
}

export function report(run) {
  const n = count(run), s = suggestRow(run), l = [];
  l.push(`# Studio Pro ${run.version}: what works`, "", `Run ${run.started} on ${run.app}, suite commit ${run.commit}${run.finished ? "" : ". **Not finished**: the parts marked not run are still to do (--resume, or --parts)"}.`, "",
    `${n.pass} pass, ${n.fail} fail, ${n["not possible"]} not possible, ${n["not run"]} not run.${run.broke ? ` **Broken on purpose: ${run.broke}. ${run.noticed ? "The run noticed." : "THE RUN DIDN'T NOTICE."}**` : ""}`, "");
  if (run.stopped) l.push(`**The run stopped:** ${run.stopped.replace(/\s+/g, " ")}`, "");
  for (const w of run.warnings ?? []) l.push(`**Warning:** ${w}`, "");
  for (const p of Object.values(run.parts)) {
    l.push(`## ${p.title}`, "", "| Check | Result | What Studio Pro said |", "|---|---|---|");
    for (const c of Object.values(p.checks)) l.push(`| ${c.what} | ${c.result === "pass" ? "pass" : `**${c.result}**`} | ${c.said.replace(/\s+/g, " ").replace(/\|/g, "\\|").slice(0, 400)} |`);
    l.push("");
  }
  l.push("## Suggested row", "", "```js", `"${run.version}": ${JSON.stringify(s.row, null, 2)},`, "```", "");
  if (s.differs.length) l.push("**Differs from the table:**", "", ...s.differs.map((d) => `- ${d.fact}: the table says ${JSON.stringify(d.table)}, this run says ${JSON.stringify(d.run)}`), "");
  else if (s.inTable) l.push("Nothing this run learnt differs from the table.", "");
  const ex = explain(run);
  if (ex.length && !run.broke) l.push("## What differs or fails, and why", "", ...ex.map((x) => `- ${x.what}: ${x.why ?? "**not explained yet**"}`), "");
  if (s.unknown.length) l.push(`Not learnt here, so null: ${s.unknown.join(", ")}.`, "");
  if (run.restored) l.push(`Test app put back: ${run.restored}`, "");
  return l.join("\n");
}

export const save = (run, file) => { fs.writeFileSync(`${file}.json`, JSON.stringify(run, null, 1)); fs.writeFileSync(`${file}.md`, report(run)); };
