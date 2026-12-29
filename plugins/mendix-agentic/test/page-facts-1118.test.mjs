// What the page guard sees on a page as Studio Pro 11.18 reads it, and that its put-back is one (saved live, SPB-258).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { compareFacts, extractFacts } from "../skills/studio-pro-authoring/scripts/lib/page-facts.mjs";
import { revertPatches } from "../skills/studio-pro-authoring/scripts/lib/page-revert.mjs";
const page = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/studio-pro-11.18/page-${n}.json`, import.meta.url), "utf8"));

test("title, layout, a grid's headers and what a button calls are seen", () => {
  const f = extractFacts(page("Account_Overview"));
  assert.equal(f.widgets["(page)"].texts.title, "en_US: Accounts | nl_NL: Gebruikers");
  assert.equal(f.widgets.dataGrid21.texts["columns[0].header"], "Full name | Volledige naam");
  assert.ok(f.widgets.dataGrid21.binds.includes("Administration.Account.FullName"));
  assert.ok(extractFacts(page("nanoflow-button")).widgets.btnNano.actionRefs.includes("MyFirstModule.ZZ_NACT"));
});
test("a lost column header, language, layout and button are each reported, and the put-back restores them", () => {
  const was = page("Account_Overview"), now = structuredClone(was);
  JSON.stringify(now, (k, v) => { if (v?.name === "dataGrid21") v.object.columns[0].header.template.translations[1][1] = "x"; return v; });
  now.layoutCall.layout = "Atlas_Core.Atlas_TopBar"; now.title.translations.pop();
  const said = compareFacts(extractFacts(was), extractFacts(now)).map((x) => x.text).join("\n");
  assert.match(said, /Volledige naam/); assert.match(said, /Atlas_Default/); assert.match(said, /Gebruikers/);
  const btn = page("nanoflow-button"), less = structuredClone(btn); less.layoutCall.arguments[0].widgets.pop();
  assert.match(compareFacts(extractFacts(btn), extractFacts(less)).map((x) => x.text).join(), /btnNano[\s\S]*ZZ_NACT/);
  for (const [a, b] of [[was, now], [btn, less]]) {
    const doc = structuredClone(b);
    for (const { op, path, value } of revertPatches(a, b).ops) {
      const keys = path.split("/").slice(1), last = keys.pop();
      const at = keys.reduce((o, k) => o[k], doc); if (op === "add") at.splice(last === "-" ? at.length : Number(last), 0, value); else if (op === "remove") at.splice(Number(last), 1); else at[last] = value;
    }
    assert.deepEqual(doc, a);
  }
});
