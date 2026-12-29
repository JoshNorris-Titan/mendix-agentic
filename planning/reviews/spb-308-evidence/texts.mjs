// Changing a page's words with ped_update_document at their own path: the other languages kept? And a text added on 11.12.
import crypto from "node:crypto"; import { wait } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-308-version-questions/planning/tools/prove-version/session.mjs";
const PT = "Pages$Page";
const again = (u) => { const m = new Map(); const walk = (o) => { if (Array.isArray(o)) return o.map(walk); if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).filter(([k]) => !["$UnitID", "$BaseTypes", "$ModuleName", "$QualifiedName"].includes(k)).map(([k, v]) => [k, walk(v)])); if (typeof o === "string" && /^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(o)) { if (!m.has(o)) m.set(o, crypto.randomUUID()); return m.get(o); } return o; }; return walk(u); };
// every leaf by its path, ids left out
const flat = (o, p = "", out = {}) => { if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { if (!/^\$(ID|UnitID|BaseTypes)$/.test(k)) flat(v, `${p}/${k}`, out); } else out[p] = o; return out; };
const diff = (a, b) => { const x = flat(a), y = flat(b); return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => x[k] !== y[k]).map((k) => `${k}: ${JSON.stringify(x[k])} -> ${JSON.stringify(y[k])}`); };
export default async ({ s, w, say, step }) => {
  const G = "MyFirstModule.ZZ_Grid", get = () => w.unit(PT, G), src = (await s.model.list(PT)).find((u) => u.$QualifiedName === "Administration.Account_Overview");
  await step("a copy of Account_Overview", async () => s.model.create({ ...again(await s.model.get(src.$ID)), name: "ZZ_Grid", url: "", allowedRoles: ["MyFirstModule.User"] }, "MyFirstModule").then(() => "made")); await wait(4);
  const read = (p) => step(`read ${p}`, () => s.call("ped_read_document", { documentType: PT, documentName: G, paths: [p] }).then((t) => t.slice(0, 900)));
  const change = async (what, path, operation) => { const before = await get(); const said = await step(what, () => s.call("ped_update_document", { documentType: PT, documentName: G, operations: [{ path, operation }] })); await wait(2); const d = diff(before, await get()); say(`   ${d.length} value(s) differ: ${d.slice(0, 5).join(" ; ").slice(0, 700)}`); return said; };
  await read("/title"); await change("the title's text at its own path", "/title/translations/0/text", { type: "set", value: "Changed at its path" });
  const u = await get(); let at = ""; const go = (o, p) => { if (at || !o || typeof o !== "object") return; if (o.$Type === "Pages$DynamicText") { at = p; return; } for (const [k, v] of Object.entries(o)) if (!k.startsWith("$")) go(v, `${p}/${k}`); }; go(u, ""); say(`first text: ${at}`);
  await read(`${at}/content`); await change("a text's words at their own path", `${at}/content/template/translations/0/text`, { type: "set", value: "Words at their path" });
  const L = "/layoutCall/arguments/0/widgets";
  for (const [n, c] of [["a string", "Proof text"], ["an element", { $Type: "Pages$ClientTemplate", text: "Proof text" }]]) if (await change(`a text added, its content ${n}`, L, { type: "add", value: { $Type: "Pages$DynamicText", name: "txtProof", renderMode: "H2", content: c } })) { const i = (await get()).layoutCall.arguments[0].widgets.findIndex((x) => x.name === "txtProof"); say(`it is at ${i}`); if (i >= 0) await change("and removed", L, { type: "remove", index: i }); break; }
  await step("checks", async () => { await s.settle(w); const x = s.mxCheck(); return `${x.summary} ${x.errors.join("; ")}`; });
};
