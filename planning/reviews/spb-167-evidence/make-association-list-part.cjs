// SPB-167: writes fixtures/data/sample-parts/zz-association-lists.json in an Ameristar mirror.
// For every list in fixtures/model whose source is an XPath list over an association with no
// start variable (the enclosing object is the start), pin the list per object in scope to the
// sample objects whose reference names that object, sorted by the list's sort bar.
// Usage: node make-association-list-part.cjs <mirror dir>
const fs = require("fs"), path = require("path");
const root = process.argv[2];
const sample = JSON.parse(fs.readFileSync(path.join(root, "fixtures/data/sample.json"), "utf8"));
const existing = new Set();
for (const f of fs.readdirSync(path.join(root, "fixtures/data/sample-parts"))) {
  if (f === "zz-association-lists.json") continue;
  const p = JSON.parse(fs.readFileSync(path.join(root, "fixtures/data/sample-parts", f), "utf8"));
  for (const [page, d] of Object.entries(p.pages || {})) for (const w of Object.keys(d.dataSources || {})) existing.add(page + "|" + w);
}
const pages = {}, report = [];
const modelDir = path.join(root, "fixtures/model");
for (const f of fs.readdirSync(modelDir).filter((x) => x.endsWith(".json")).sort()) {
  const page = f.replace(/\.json$/, "");
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    const ds = o.dataSource;
    if (o.name && ds && (ds.$Type === "Pages$ListViewXPathSource" || ds.$Type === "CustomWidgets$CustomWidgetXPathSource") &&
        ds.entityRef && ds.entityRef.$Type === "DomainModels$IndirectEntityRef" && !ds.sourceVariable) {
      const steps = ds.entityRef.steps;
      if (existing.has(page + "|" + o.name)) report.push(`${page} ${o.name}: already bound by a part, left alone`);
      else if (steps.length !== 1) report.push(`${page} ${o.name}: ${steps.length} steps, not pinned`);
      else {
        const { association, destinationEntity } = steps[0];
        const objs = (sample.objects[destinationEntity] || []).filter((x) => association in x);
        const keys = ((ds.sortBar || {}).sortItems || []).map((s) => [s.attributeRef.attribute.split(".").pop(), s.sortDirection === "Descending" ? -1 : 1]);
        const byScope = {};
        for (const x of objs) for (const owner of [].concat(x[association] ?? [])) (byScope[owner] ||= []).push(x);
        for (const k of Object.keys(byScope)) {
          byScope[k].sort((a, b) => { for (const [attr, dir] of keys) { if (a[attr] < b[attr]) return -dir; if (a[attr] > b[attr]) return dir; } return 0; });
          byScope[k] = byScope[k].map((x) => x.$id);
        }
        // A constraint: each [Attr = 'text' | true() | false() | $PageState/Attr] is applied here.
        // $PageState/... is read from the page's PageState parameter binding, one list per page case
        // (so the list follows ?case=, but not a tab clicked on the page: DIVERGENCES.md D2).
        const conds = xp(ds) ? [...ds.xPathConstraint.matchAll(/\[\s*(\w+)\s*=\s*('([^']*)'|true\(\)|false\(\)|\$PageState\/(\w+))\s*\]/g)] : [];
        if (xp(ds) && conds.map((m) => m[0]).join("") !== ds.xPathConstraint.replace(/\]\s*\[/g, "][").trim()) { report.push(`${page} ${o.name}: constraint ${JSON.stringify(ds.xPathConstraint)} not understood, not pinned`); return; }
        const psBinding = (sample.pages[page] && sample.pages[page].parameters || {}).PageState;
        const psOf = (id) => (sample.objects["Main.PageState"] || []).find((x) => x.$id === id);
        const matches = (row, ps) => conds.every((m) => {
          const want = m[3] !== undefined ? m[3] : m[2] === "true()" ? true : m[2] === "false()" ? false : ps ? ps[m[4]] : undefined;
          return (typeof want === "boolean" ? row[m[1]] === true : row[m[1]]) === want; // an unset Boolean is false
        });
        const usesPs = conds.some((m) => m[4] !== undefined);
        const idsFor = (ids, ps) => ids.filter((id) => matches(objs.find((x) => x.$id === id), ps));
        for (const k of Object.keys(byScope)) {
          const ids = byScope[k];
          if (!usesPs) byScope[k] = idsFor(ids);
          else if (typeof psBinding === "string") byScope[k] = idsFor(ids, psOf(psBinding));
          else if (psBinding && typeof psBinding === "object") {
            const byCase = {};
            for (const [c, id] of Object.entries(psBinding.byCase || {})) byCase[c] = idsFor(ids, psOf(id));
            byScope[k] = { byCase, default: idsFor(ids, psOf(psBinding.default)) };
          } else { report.push(`${page} ${o.name}: $PageState has no sample binding, not pinned`); return; }
        }
        if (conds.length) report.push(`${page} ${o.name}: constraint ${JSON.stringify(ds.xPathConstraint)} applied${usesPs ? " per page case" : ""}`);
        ((pages[page] ||= { dataSources: {} }).dataSources)[o.name] = { byScope, default: [] };
        report.push(`${page} ${o.name}: ${association} -> ${Object.keys(byScope).length} owner(s), ${objs.length} row(s)`);
      }
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(JSON.parse(fs.readFileSync(path.join(modelDir, f), "utf8")));
}
function xp(ds) { return typeof ds.xPathConstraint === "string" && ds.xPathConstraint.trim(); }
const part = {
  $comment: "SPB-167: pins each list over an association that names no start variable (the mirror engine cannot start it from the enclosing object yet) to the sample rows that reference the object in scope. Generated by planning/reviews/spb-167-evidence/make-association-list-part.cjs in the mendix-agentic repo; re-run it after changing those rows, and delete this file once the suite engine resolves these lists itself.",
  pages,
};
fs.writeFileSync(path.join(root, "fixtures/data/sample-parts/zz-association-lists.json"), JSON.stringify(part, null, 2) + "\n");
console.log(report.join("\n"));
