// every call the suite prints for a page, per version, sent back through the hook: none refused, the title ends as it was
import * as S from "./sim.mjs"; const { world, upd, set, pg, titles, doc, EN, cp, T, jsons } = S;
const NM = "/layoutCall/arguments/0/widgets/0/name", NL = [["nl_NL", "Gebruikers"]]; let bad = 0, n = 0;
const DE = (v) => (v === 18 ? ["de_DE", "Konten"] : { $Type: "Texts$Translation", languageCode: "de_DE", text: "Konten" });
const title = (v, l) => (v === 15 ? (l.find(([c]) => c === "en_US") ?? l[0])[1] : v === 18 ? { $Type: "Texts$Text", translations: cp(l) } : T(l));
for (const v of process.argv.slice(2).map(Number)) for (const was of [EN, NL]) for (const root of [false, true]) {
  const cases = { widget: (w) => w.send("pg_patch_page", pg([{ op: "replace", path: NM, value: "zz" }])) };
  if (v > 15) cases.swap = (w) => w.send("pg_patch_page", pg([{ op: "add", path: "/title/translations/-", value: DE(v) }, { op: "remove", path: "/title/translations/0" }]));
  if (v > 15) cases.added = (w) => w.send("pg_patch_page", pg([{ op: "add", path: "/title/translations/-", value: DE(v) }]));
  if (v === 15) cases.words = (w) => w.send("pg_patch_page", pg([{ op: "replace", path: "", value: { ...S.body(), title: "People" } }]));
  if (v < 17) cases.pedWidget = (w) => w.send("ped_update_document", upd([set(NM, "zz"), set("/title/translations/0/text", "People")]));
  if (v < 17) cases.pedRemove = (w) => w.send("ped_update_document", upd([{ path: "/title/translations", operation: { type: "remove", index: 0 } }]));
  if (v > 16) cases.delete = (w) => w.send("lisp_run_script", { script: "(delete-document Pages$Page M.P)" }, (d) => { delete d["M.P"]; });
  for (const [what, go] of Object.entries(cases)) {
    const w = await world(v); w.docs["M.P"] = doc(cp(was)); const first = await go(w); n++; let denied = first.denied ? [`the write itself: ${first.denied}`] : [], sent = 0;
    for (const c of jsons(first.after ?? "")) { const r = await w.send(c.patches ? "pg_patch_page" : "ped_update_document", c); sent++; if (r.denied) denied.push(r.denied); }
    const f = w.records("M.P")[0];
    for (let i = 0; i < 5; i++) { const out = await w.revert(f, "--over-later-changes", ...(root && !i ? ["--root"] : [])), cs = jsons(out); if (!cs.length) { if (!/already matches/.test(out)) denied.push(`stopped: ${out.slice(0, 200)}`); break; }
      for (const c of cs) { const tool = c.patches ? "pg_patch_page" : c.script ? "lisp_run_script" : "ped_update_document", mk = c.script?.startsWith("(create"); sent++;
        const r = await w.send(tool, c, mk ? (d) => { const b = S.body(); b.layoutCall.arguments = []; d["M.P"] = { title: [["en_US", "P"]], body: b, own: { ...S.OWN(), url: "" } }; } : c.script ? (d) => { d["M.P"].own = S.OWN(); } : undefined); if (r.denied) denied.push(r.denied); } }
    const end = titles(w), want = was.map((t) => t.join("=")).join(" | "), ok = !denied.length && end.split(" | ").sort().join() === want.split(" | ").sort().join(); if (!ok) bad++;
    console.log(ok ? "ok  " : "BAD ", `11.${v}`, was.length === 1 ? "nl only" : "en+nl", root ? "--root" : "", what, `${sent} calls`, ok ? "" : `title ${end}; ${denied.map((d) => d.slice(0, 300)).join(" // ")}`); w.done();
  }
}
console.log(`${n} chains, ${bad} bad`);
