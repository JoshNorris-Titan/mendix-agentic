// SPB-256, round one: the jobs of an ordinary working day, none of which takes the mouse.
// A part's fixtures are its own (module ZZ_PV<n>), so each can be run alone. Facts come from what happened here, never
// from the version table: that is what makes "it agrees with the table" worth anything.
import path from "node:path";
import assert from "node:assert/strict";
import { connect as reader, findDocuments, readDocument } from "../../../../plugins/mendix-agentic/skills/studio-pro-authoring/scripts/lib/mcp.mjs";
import { extractFacts } from "../../../../plugins/mendix-agentic/skills/studio-pro-authoring/scripts/lib/page-facts.mjs";
import { handlerKind } from "../../../../plugins/mendix-agentic/lib/handlers.mjs";
import { applyChecked, cliChecks, makePlan } from "../../../../plugins/mendix-agentic/skills/autonomous/scripts/restructure.mjs";
import { AUTHOR, wait } from "../session.mjs";
import { NotPossible, NotRun, Refused } from "../core.mjs";

const need = (v, what) => { if (v === undefined) throw new NotRun(`needs ${what}, which didn't work`); return v; };
const line = (t) => t.split("\n").filter(Boolean).slice(-1)[0] ?? "";

export const reads = {
  id: "reads", title: "Opening and looking at the app",
  checks: {
    open: "Opens on its own port and answers", kind: "The connection is one of the two kinds the suite knows", modules: "Lists the app's modules",
    find: "Finds a module's documents", domain: "Reads a domain model in full", microflow: "Reads a microflow", page: "Reads a page, its title and layout included", jobs: "Every job behind execute_handler is one the suite has sorted into read or write",
    shape: "The error check takes a form the suite knows, and a clean app reads as clean", outside: "Studio Pro's own command-line check agrees the app is clean",
  },
  async run({ s, w }, check) {
    await check("open", async () => { assert.ok(s.names.length, "no tools"); return { said: `${s.names.length} tools on port ${s.port}` }; });
    await check("kind", async () => {
      const kind = s.names.includes("lisp_run_script") ? "script" : ["ped_read_document", "ped_update_document", "ped_create_document"].every((n) => s.names.includes(n)) ? "documents" : null;
      assert.ok(kind, `neither kind: ${s.names.join(", ")}`); return { said: `${kind}: ${s.names.join(", ")}`, facts: { connection: kind } };
    });
    const c = await reader(s.port), call = c.call; c.call = (n, ...a) => (s.fake(n) ? '("success")' : call(n, ...a));   // the suite's own reading client
    const names = (t) => s.model.list(t).then((l) => l.filter((u) => u.$ModuleName === "MyFirstModule").map((u) => u.$QualifiedName).sort());
    await check("modules", async () => { const t = await c.call("list_modules"); for (const u of await s.model.list("Projects$Module")) assert.ok(t.includes(u.name), `${u.name} is missing`); return { said: t }; });
    await check("find", async () => {
      const got = (await findDocuments(c, "MyFirstModule", "Microflows$Microflow")).map((d) => d.qualifiedName ?? d.name ?? d).map((n) => (String(n).includes(".") ? n : `MyFirstModule.${n}`)).sort();
      assert.deepEqual(got, await names("Microflows$Microflow")); return { said: got.join(", ") };
    });
    await check("domain", async () => {
      const d = await readDocument(c, "DomainModels$DomainModel", "MyFirstModule", { depth: 4 }), m = await w.dm("MyFirstModule");
      const flat = (x) => x.entities.map((e) => `${e.name}(${e.attributes.map((a) => a.name)}) rules ${e.accessRules.map((r) => `${r.moduleRoles}${r.xPathConstraint ?? ""}`)}`).join("; ");
      assert.equal(flat(d), flat(m)); return { said: flat(d) };
    });
    await check("microflow", async () => {
      const d = JSON.stringify(await readDocument(c, "Microflows$Microflow", "MyFirstModule.ACT_Order_Caller", { depth: 6 }));
      assert.match(d, /MyFirstModule\.SUB_Order_Target/, "the call it makes isn't in the read"); return { said: d.slice(0, 200) };
    });
    await check("page", async () => {
      if (!s.names.includes("pg_read_page")) throw new NotPossible(`no pg_read_page: ${s.names.join(", ")}`);
      const t = await c.call("pg_read_page", { moduleName: "MyFirstModule", pageName: "Order_Page", depth: 200 }); assert.match(t, /widget|layout/i, t.slice(0, 300));
      // what the suite's page guard gets out of it: it compares these, so a page shape it can't read would hide every loss
      const g = extractFacts(JSON.parse(t)).widgets, p = g["(page)"]; assert.ok(p.texts.title, `no title read: ${t.slice(0, 300)}`); assert.ok(p.binds.some((b) => /layout|atlas/i.test(b)), `no layout read: ${t.slice(0, 300)}`); assert.ok(Object.keys(g).length > 1, "no widgets read");
      return { said: `"${p.texts.title}" on ${p.binds.join(", ")}, ${Object.keys(g).length - 1} named widgets` };
    });
    await check("jobs", async () => {
      if (!s.names.includes("query_handlers")) return { said: "no query_handlers: no such jobs here" };
      const t = await c.call("query_handlers", { operation: "list" }), names = [...new Set([...t.matchAll(/"name"\s*:\s*"([^"]+)"/g)].map((m) => m[1]))]; assert.ok(names.length, `no names in the list: ${t.slice(0, 300)}`);
      const odd = names.filter((n) => handlerKind(n) === null); assert.deepEqual(odd, [], `not in lib/handlers.mjs, so they count as changes: ${odd.join(", ")}`); return { said: names.map((n) => `${n} (${handlerKind(n)})`).join(", ") };
    });
    await check("shape", async () => {
      const shape = w.shape(), r = w.check(["MyFirstModule", "Microflow:MyFirstModule.ACT_Order_Caller"]); assert.ok(r.clean, r.out); return { said: `${shape}: ${line(r.out)}`, facts: { errorCheck: shape } };
    });
    await check("outside", async () => { const m = s.mxCheck(); assert.equal(m.errors.length, 0, m.errors.join("; ")); return { said: m.summary }; });
  },
};

export const writes = {
  id: "writes", title: "Changing the app",
  checks: {
    module: "Makes a module", entity: "Makes an entity with attributes", role: "Makes a module role", association: "Makes an association",
    update: "Changes something already there", saves: "Whether a change is on disk at once is known", refused: "A wrong change is refused, and changes nothing",
    remove: "The suite's delete removes a microflow and its check agrees", clean: "No errors afterwards, inside and out",
  },
  async run({ s, w }, check) {
    const M = "ZZ_PV1";
    const mod = await check("module", async () => ({ said: await w.module(M) }));
    const ent = await check("entity", async () => { need(mod, "a module"); await w.entity(M, "Tag", [["Label", "String"]]); return { said: await w.entity(M, "Item", [["Name", "String"], ["Qty", "Integer"], ["Price", "Decimal"], ["Done", "Boolean"], ["At", "DateTime"]]) }; });
    await check("role", async () => { need(mod, "a module"); try { return { said: await w.role(M, "Tester") }; } catch (e) { if (e instanceof Refused && /is not supported|No API registered|Unknown document type/i.test(e.message)) throw new NotPossible(e.message); throw e; } });
    await check("association", async () => { need(ent, "two entities"); return { said: await w.association(M, "Tag_Item", "Tag", "Item") }; });
    await check("update", async () => ({ said: await w.documentation("Microflows$Microflow", "MyFirstModule.SUB_Order_Target", "changed by prove-version") }));
    await check("saves", async () => {
      await wait(20); const before = s.disk(), mpr = s.git("status", "--porcelain").length, t0 = Date.now(), text = `saved? ${t0}`;
      await w.documentation("Microflows$Microflow", "MyFirstModule.SUB_Order_Target", text);
      for (; Date.now() - t0 < 25000; await wait(1)) if (s.disk().newest > before.newest) return { said: `on disk within ${Math.ceil((Date.now() - t0) / 1000)} s, nothing pressed`, facts: { savesWrites: true } };
      return { said: `not on disk 25 s later (${mpr ? "earlier changes are" : "nor are the earlier ones"})`, facts: { savesWrites: false } };
    });
    await check("refused", async () => {
      const before = JSON.stringify(await w.dm("MyFirstModule")); let said;
      try { said = await w.entity("MyFirstModule", "Bad Name!", [["X", "NoSuchType"]]); } catch (e) { if (!(e instanceof Refused)) throw e; said = e.message; }
      assert.equal(JSON.stringify(await w.dm("MyFirstModule")), before, `the model changed: ${said}`); assert.match(said, /error|fail|invalid|must|expected|refus/i, `it didn't say no: ${said}`); return { said };
    });
    await check("remove", async () => {
      await s.model.create({ ...(await fresh(s, w, "MyFirstModule.SUB_Order_Target")), name: "ZZ_PV_Gone" }, "MyFirstModule");
      await w.until("the microflow to delete", () => w.unit("Microflows$Microflow", "MyFirstModule.ZZ_PV_Gone"));
      const m = client(s), P = await makePlan(m, s.dir, { action: "delete", target: "MyFirstModule.ZZ_PV_Gone" }); assert.deepEqual(P.report.stops, []);
      await applyChecked(m, P, s.dir, () => {}, checksOf(s, w));
      assert.equal(await w.unit("Microflows$Microflow", "MyFirstModule.ZZ_PV_Gone"), null, "still there"); assert.equal(P.outcome, "clean", P.why); return { said: P.outcome };
    });
    await check("clean", async () => {
      need(mod, "a change to check"); await s.settle(w); const r = w.check(["MyFirstModule", M]); assert.ok(r.clean, r.out);
      const x = s.mxCheck(); assert.equal(x.errors.length, 0, x.errors.join("; ")); return { said: `${line(r.out)} ${x.summary}` };
    });
  },
};
// what restructure.mjs wants of a model client, on the copy's own (model.mjs asks for a plan's approval, which a test app has none of)
export function client(s) {
  const c = s.model, m = {
    all: () => c.req("GET", "/model/units"), list: c.list, get: c.get, remove: c.remove, query: c.query,
    async byName(t, n) { const u = (await c.list(t)).find((x) => x.$QualifiedName === n); if (!u) throw new Error(`no ${t} named ${n}`); return c.get(u.$ID); },
    async ops(id, o) { await c.ops(id, o); return c.get(id); }, createAs: (unitJson, containerId) => c.req("POST", "/model/units", { unitJson, containerId }),
    async moduleId(n) { const x = (await c.list("Projects$Module")).find((u) => u.name === n); if (!x) throw new Error(`no module ${n}`); return x.$ID; },
    async create(u, mod) { return m.createAs((await ids())(u), await m.moduleId(mod)); },
  };
  return m;
}
const ids = async () => (await import("../../../../plugins/mendix-agentic/skills/autonomous/scripts/unit-json.mjs")).freshIds;
export const fresh = async (s, w, name) => (await ids())(await w.unit("Microflows$Microflow", name));
// restructure's own checks, with the error-check form asked of the connection: check-all goes by the version's row otherwise
export const checksOf = (s, w) => ({ ...cliChecks({ workspace: s.ws, mx: s.mx, mpr: s.mpr }), async check(entries) { await wait(4); const r = w.check(entries); return { errors: r.errors ? 1 : 0, unsure: !r.clean && !r.errors, detail: r.out }; } });

export const errors = {
  id: "errors", title: "Finding errors",
  checks: { found: "A real error is reported, on the right document", outside: "The command-line check finds the same one", fixed: "Once put right, it reads as clean again" },
  async run({ s, w }, check) {
    const N = "MyFirstModule.SUB_Number_Double", u = await w.unit("Microflows$Microflow", N), end = u.objectCollection.objects.find((o) => o.$Type === "Microflows$EndEvent");
    const set = (value) => s.model.ops(u.$ID, [{ type: "setProperty", unitId: u.$ID, targetId: end.$ID, propertyName: "returnValue", value }]);
    let broke; const t0 = Date.now();
    try {
      broke = await check("found", async () => { 
        await set("$NoSuchVariable * 2"); const from = Date.now(), secs = () => Math.round((Date.now() - from) / 1000); await wait(5);
        // the first answers after opening can be "none" before Studio Pro's checker has run (tested-limits.md): asked again
        // for a minute, and how long it was wrong is in the result
        let r, wrong = 0; for (;;) { r = w.check([`Microflow:${N}`]); if (r.errors || secs() > 60) break; wrong++; await wait(3); }
        assert.ok(r.errors, `the error wasn't reported in ${secs()} s: ${r.out}`); assert.match(r.out, /NoSuchVariable/, "it reports another error, not this one");
        return { said: `${wrong ? `said there was no error ${wrong} time(s) first, until ${secs()} s after the change. ` : ""}${r.out.split("\n").slice(0, 3).join(" ")}` };
      });
      await check("outside", async () => { need(broke, "the reported error"); await s.toDisk(t0); const m = s.mxCheck(); assert.match(m.errors.join("\n"), /NoSuchVariable/); return { said: m.errors[0] }; });
    } finally { await set(end.returnValue); }
    await check("fixed", async () => { need(broke, "the reported error"); await wait(5); const r = w.check([`Microflow:${N}`]); assert.ok(r.clean, r.out); return { said: line(r.out) }; });
  },
};

const O = "MyFirstModule.Order", C = "MyFirstModule.Customer", U = "MyFirstModule.User", G = "MyFirstModule.Manager";
// each change with the arguments access-rules.mjs plan takes; the order leaves each rule findable by the next
const CHANGES = {
  "member-rights": [O, U, ["--member", "Amount", "--rights", "None"], "Changes one member's rights"],
  "default-rights": [O, U, ["--default-rights", "ReadOnly", "--exception", "proof"], "Changes the rights new members get"],
  create: [O, G, ["--create", "false"], "Turns creating off"], delete: [O, G, ["--delete", "true", "--exception", "proof"], "Turns deleting on"],
  xpath: [O, G, ["--xpath", "[Amount > 0]"], "Changes which rows a role sees"],
  "add-role": [C, U, ["--add-role", G], "Gives a rule to one more role"], "remove-role": [C, `${U},${G}`, ["--remove-role", G], "Takes a role off a rule"],
  "new-rule": [C, U, ["--new-rule", "--xpath", "[Name != 'proof']", "--member", "Name", "--rights", "ReadOnly"], "Adds a rule"],
  "remove-rule": [C, U, ["--xpath-has", "proof", "--remove-rule"], "Removes a rule"],
};
const RETIRE = ["new-rule", "xpath", "create", "delete", "add-role", "remove-role"];   // what "retire" in the table stands for
export const access = {
  id: "access", title: "Who can see what",
  checks: { ...Object.fromEntries(Object.entries(CHANGES).map(([k, v]) => [k, v[3]])), level: "How much of this the connection takes matches a level the suite knows" },
  async run({ s, w }, check) {
    const tool = path.join(AUTHOR, "access-rules.mjs"), form = w.script ? "11.17.0" : "11.15.0", did = {}, cant = {};
    for (const [k, [entity, role, args]] of Object.entries(CHANGES)) did[k] = await check(k, async () => {
      const snap = path.join(s.ws, `access-${k}.json`), p = s.node(tool, ["plan", "--entity", entity, "--role", role, ...args, "--version", form, "--port", String(s.port), "--out", snap]);
      if (p.status !== 0 && k === "remove-rule" && !did["new-rule"]) throw new NotRun("there is no added rule to remove");
      if (p.status !== 0 && k === "remove-role" && !did["add-role"]) throw new NotRun("no rule holds the second role");
      if (p.status !== 0) throw new Error(`plan: ${p.out}`);
      const lisp = p.stdout.match(/\nSCRIPT[^\n]*\n([\s\S]*?)\n\s*\nThen:/)?.[1], calls = [...p.stdout.matchAll(/^--- call \d+ of \d+: (\S+)\n(.+)$/gm)];
      if (!lisp && !calls.length) cant[k] = true;
      if (!lisp && !calls.length) throw new NotPossible(`the suite has no call for it on ${form}'s kind of connection: ${p.stdout.slice(-700)}`);
      let said = "";
      try { if (lisp) said = (await w.lisp(lisp)).join(" "); else for (const c of calls) said = await s.call(c[1], JSON.parse(c[2])); }
      // 11.12.2's two ways of saying it can't; any other no, a timeout or a lost connection is a fail
      catch (e) { if (e instanceof Refused && /can only be set when they are currently null|cannot be removed/i.test(e.message)) { cant[k] = true; throw new NotPossible(e.message); } throw e; }
      const c = s.node(tool, ["check", "--snapshot", snap, "--port", String(s.port)]);
      assert.equal(c.status, 0, `accepted, but: ${c.out}`); return { said: `${said.slice(0, 200)} ${line(c.out)}` };
    });
    await check("level", async () => {
      const yes = Object.keys(CHANGES).filter((k) => did[k]), no = Object.keys(CHANGES).filter((k) => !did[k]), all = !no.length, unsure = no.filter((k) => !cant[k]);
      if (unsure.length) throw new NotRun(`can't tell: ${unsure.join(", ")} failed or wasn't tried, which isn't Studio Pro saying it can't`);
      if (!yes.length) throw new Error("no change to an access rule works");
      const level = w.script ? (all || (no.length === 1 && no[0] === "remove-role") ? "script" : null) : all ? "full" : JSON.stringify([...yes].sort()) === JSON.stringify([...RETIRE].sort()) ? "retire" : null;
      assert.ok(level, `works: ${yes.join(", ")}. Doesn't: ${no.join(", ")}. None of the suite's levels says that`); return { said: `${level}; doesn't take: ${no.join(", ") || "nothing refused"}`, facts: { accessRules: level } };
    });
  },
};

export const microflows = {
  id: "microflows", title: "Building microflows",
  checks: { returns: "A new flow keeps its return type", places: "A new flow's steps stand in order, left to right", range: "Whether a retrieve can take a range is known", steps: "Every kind of step builds, and reads back as asked", clean: "No errors in what was built", queued: "A queued call to a flow that returns a value is refused before anything is written" },
  async run({ s, w }, check) {
    const M = "ZZ_PV2", I = `${M}.Item`, T = `${M}.Tag`;
    await w.module(M); await w.entity(M, "Item", [["Name", "String"], ["Qty", "Integer"]]); await w.entity(M, "Tag", [["Label", "String"]]); await w.association(M, "Tag_Item", "Tag", "Item");
    const forms = w.script ? ["11.17.0"] : ["11.15.0", "11.12.6"], small = {};
    // two shapes are known for a return type and for a place; each is sent as mf-build makes it for a version that takes it
    for (const f of forms) {
      const name = `ZZ_Small_${f.replace(/\D/g, "_")}`, tried = small[f] = { ret: false, pos: false, said: "" };
      try {
        const u = await w.microflow({ name, module: M, returnType: "Boolean", returnValue: "$N > 1", params: [{ name: "V", type: "Integer" }], steps: [{ kind: "var", name: "N", type: "Integer", value: "$V" }, { kind: "log", node: "'ZZ'", text: "hello" }] }, f);
        const at = [/CreateVariable/, /LogMessage/, /EndEvent/].map((t) => u.objectCollection.objects.find((o) => t.test(o.action?.$Type ?? o.$Type))).map((o) => o?.relativeMiddlePoint?.x ?? o?.relativeMiddlePoint?.[0]);
        tried.ret = u.microflowReturnType?.$Type === "DataTypes$BooleanType"; tried.pos = at[0] < at[1] && at[1] < at[2]; /* in the order asked, left to right */ tried.said = `${u.microflowReturnType?.$Type}; steps at x ${at.join(", ")}`;
      } catch (e) { tried.said = e.message; }
      if (!tried.ret) await w.remove("Microflows$Microflow", `${M}.${name}`).catch(() => {});
    }
    const said = Object.entries(small).map(([f, x]) => `${f}'s form: ${x.said}`).join(" | "), ret = forms.find((f) => small[f].ret), pos = forms.find((f) => small[f].pos);
    await check("returns", async () => { assert.ok(ret, said); return { said, facts: w.script ? {} : { returnType: ret === "11.15.0" ? "string" : "object" } }; });
    await check("places", async () => { assert.ok(pos, said); return { said, facts: w.script ? {} : { position: pos === "11.15.0" ? "xy" : "relativeMiddlePoint" } }; });
    let form = ret && ret === pos ? ret : null, canRange = true; // 11.13.0 takes 11.15.0's form and still can't set a range
    await check("range", async () => {
      if (!form) throw new NotRun(`no one form gives both the return type and the places: ${said}`);
      let u; // "it can't" is Studio Pro refusing the range itself, by its place in the flow; anything else is a fail
      try {
        u = await w.microflow({ name: "ZZ_Range", module: M, steps: [{ kind: "retrieve", entity: I, out: "L", range: { offset: 0, limit: 10 } }] }, form);
      } catch (e) { await w.remove("Microflows$Microflow", `${M}.ZZ_Range`).catch(() => {}); if (!(e instanceof Refused) || !/retrieveSource\/range'/i.test(e.message)) throw e; canRange = false; if (form === "11.12.6") form = "11.12.2"; return { said: `it can't: ${e.message}`, facts: { retrieveRange: false } }; }
      const r = JSON.stringify(u.objectCollection.objects.find((o) => o.action)?.action.retrieveSource?.range ?? null);
      // taken without a word and not there is a fail, never "it can't": it may be this test's own mistake
      if (!/CustomRange/.test(r) || !/"10"/.test(r)) throw new Error(`accepted, but the range reads ${r}`);
      return { said: r, facts: { retrieveRange: true } };
    });
    const flows = [
      { name: "ZZ_Void", module: M, documentation: "queued target", steps: [{ kind: "log", node: "'ZZ'", text: "queued" }] },
      { name: "ZZ_Helper", module: M, params: [{ name: "Value", type: "Integer" }], returnType: "Integer", steps: [{ kind: "end", value: "$Value + 1" }] },
      { name: "ZZ_All", module: M, documentation: "every step kind. \"double\" and 'single' quotes.", params: [{ name: "Start", type: "Integer" }, { name: "Seed", type: "Object", entity: I }], returnType: "Boolean", returnValue: "$Counter > 1", roles: [], steps: [
        { kind: "var", name: "Counter", type: "Integer", value: "$Start" }, { kind: "var", name: "Label", type: "String", value: "'zz'" },
        { kind: "create", entity: I, out: "NewItem", commit: "No", items: { Name: "$Label", Qty: "$Counter" } }, { kind: "change", variable: "NewItem", entity: I, items: { Qty: "$Counter + 2" }, refresh: true },
        { kind: "commit", variable: "NewItem" }, { kind: "commit", variable: "Seed", events: false }, { kind: "create", entity: T, out: "NewTag", items: { Label: "'t'" } },
        { kind: "retrieve", entity: I, xpath: "[Qty > 0]", out: "Items", ...(canRange && { range: { offset: 0, limit: 10 } }), sort: [{ attribute: "Name" }, { attribute: "Qty", order: "Descending" }] },
        { kind: "retrieve", entity: I, out: "FirstItem", first: true }, { kind: "retrieve", from: "NewTag", association: `${M}.Tag_Item`, out: "TagItem" }, { kind: "count", list: "Items", out: "ItemCount" },
        { kind: "log", level: "Warning", node: "'ZZ'", text: "{1} items, counter {2}", args: ["toString($ItemCount)", "toString($Counter)"] },
        { kind: "call", microflow: `${M}.ZZ_Helper`, args: { Value: "$ItemCount" }, out: "Plus" }, { kind: "set", variable: "Counter", value: "$Plus" },
        { kind: "call", microflow: `${M}.ZZ_Void`, queue: "MyFirstModule.Order_Queue", retry: { kind: "fixed", retries: 2, interval: 5, unit: "minutes" } },
        { kind: "report", message: "Counter is set" }, { kind: "assert", name: "Counter positive", expression: "$Counter > 0", failure: "'Counter was not positive'" },
        { kind: "split", expression: "$Counter > 100", caption: "Too big?", then: [{ kind: "end", value: "false" }], else: [] },
        { kind: "split", expression: "$Counter > 0", caption: "Positive?", then: [{ kind: "delete", variable: "NewItem" }], else: [{ kind: "set", variable: "Counter", value: "0" }] }] },
    ];
    const built = await check("steps", async () => {
      if (!form) throw new NotRun(`no known form fits this connection: ${said}`);
      const kinds = {}; let last;
      for (const f of flows) {
        last = await w.microflow(f, form);
        if (!w.script) { const c = w.build(f, form, ["--compare"]); assert.equal(c.status, 0, `${f.name}: ${c.out}`); }
      }
      for (const o of last.objectCollection.objects) { const k = (o.action?.$Type ?? o.$Type).replace("Microflows$", ""); kinds[k] = (kinds[k] ?? 0) + 1; }
      const want = { StartEvent: 1, EndEvent: 2, ExclusiveSplit: 2, CreateVariableAction: 2, CreateObjectAction: 2, ChangeObjectAction: 1, CommitAction: 2, RetrieveAction: 3, AggregateListAction: 1, LogMessageAction: 1, MicroflowCallAction: 4, ChangeVariableAction: 2, DeleteAction: 1 };
      for (const [k, n] of Object.entries(want)) assert.equal(kinds[k], n, `${k}: ${kinds[k] ?? 0} landed, ${n} asked for (${JSON.stringify(kinds)})`);
      // what was asked for, looked up in what is there now, whichever connection took it
      const has = new Set(); (function walk(v) { if (v && typeof v === "object") Object.values(v).forEach(walk); else has.add(String(v)); })(last);
      const asked = ["$Start", "'zz'", "$Label", "$Counter", "$Counter + 2", "'t'", "[Qty > 0]", "Descending", "Warning", "toString($ItemCount)", "toString($Counter)", "$ItemCount", "$Plus", "MyFirstModule.Order_Queue", "$Counter > 0", "'Counter was not positive'", "$Counter > 100", "false", "$Counter > 1", "Too big?", `${M}.ZZ_Helper`, `${M}.ZZ_Void`, `${M}.Tag_Item`, ...(canRange ? ["10"] : [])];
      const lost = asked.filter((x) => !has.has(x)); assert.deepEqual(lost, [], `asked for and not there: ${lost.join(" | ")}`);
      return { said: `${JSON.stringify(kinds)}; all ${asked.length} expressions, names and settings looked for are there` };
    });
    await check("clean", async () => { need(built, "the flows"); await s.settle(w); const r = w.check(flows.map((f) => `Microflow:${M}.${f.name}`)); assert.ok(r.clean, r.out); return { said: line(r.out) }; });
    await check("queued", async () => {
      need(built, "the flows"); const b = w.build({ name: "ZZ_Bad", module: M, steps: [{ kind: "call", microflow: `${M}.ZZ_Helper`, args: { Value: "1" }, queue: "MyFirstModule.Order_Queue" }] }, form);
      assert.equal(b.status, 2, b.out); assert.match(b.out, /REFUSED/); assert.ok(!b.wrote, "it wrote payloads all the same"); return { said: b.out.split("\n")[0] };
    });
  },
};
