// SPB-256: the same small edits on either kind of connection, sent the way a session sends them, and read back through
// Studio Pro's model service, so a connection that says "done" and did nothing is caught.
import fs from "node:fs";
import path from "node:path";
import { results } from "../../../plugins/mendix-agentic/lib/lisp.mjs";
import { AUTHOR, wait } from "./session.mjs";
import { NotPossible, Refused } from "./core.mjs";

const q = (s) => `'${String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
export class Writer {
  constructor(s) { this.s = s; }
  get script() { return this.s.kind === "script"; }
  async lisp(script) { const t = await this.s.call("lisp_run_script", { script }); const r = results(t); if (!r.length || r.some((x) => /^\s*\(?['"]?error:|\(skipped\)/i.test(x))) throw new Refused(`lisp_run_script: ${t.slice(0, 900)}`); return r; }
  // a document's own element id: an insert has to name the list's owner, the document itself included (11.18 refuses
  // (into <list>) without one; 11.17 takes both)
  async root(type, name) { const t = (await this.lisp(`(read (${type} ${name} :depth 1))`))[0], id = t.match(/\(id "(\w+)"\)/)?.[1]; if (!id) throw new Error(`the read of ${name} shows no id: ${t.slice(0, 300)}`); return id; }
  update(documentType, documentName, operations) { return this.s.call("ped_update_document", { documentType, documentName, operations }); }
  add(type, name, p, value) { return this.update(type, name, [{ path: p, operation: { type: "add", value } }]); }

  // ---- read back, not over the connection ----
  async unit(type, name) { // name: Module.Doc, or a module's name for its domain model or security
    const u = (await this.s.model.list(type)).find((x) => (name.includes(".") ? x.$QualifiedName === name : x.$ModuleName === name || x.name === name));
    return u ? this.s.model.get(u.$ID) : null;
  }
  async until(what, fn, seconds = 20) { for (const end = Date.now() + seconds * 1000; ;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`the call was accepted, but ${what} isn't in the model ${seconds} s later`); await wait(2); } }

  async module(name) {
    if (await this.unit("Projects$Module", name)) return "already there";
    const said = this.script ? (await this.lisp(`(create-module ${name})`))[0] : await this.s.call("ped_create_module", { moduleName: name });
    await this.until(`module ${name}`, () => this.unit("Projects$Module", name)); return said;
  }
  async role(mod, name) {
    const said = this.script ? (await this.lisp(`(update Security$ModuleSecurity ${mod} (insert (into (id "${await this.root("Security$ModuleSecurity", mod)}") moduleRoles) (ModuleRole ${q(name)})))`))[0] : await this.add("Security$ModuleSecurity", mod, "/moduleRoles", { $Type: "Security$ModuleRole", name });
    await this.until(`module role ${mod}.${name}`, async () => (await this.unit("Security$ModuleSecurity", mod))?.moduleRoles.some((r) => r.name === name)); return said;
  }
  dm(mod) { return this.unit("DomainModels$DomainModel", mod); }
  async entity(mod, name, attrs) {
    if ((await this.dm(mod))?.entities.some((e) => e.name === name)) return "already there";
    const said = this.script ? (await this.lisp(`(update DomainModels$DomainModel ${mod} (insert (into (id "${await this.root("DomainModels$DomainModel", mod)}") entities) (Entity ${q(name)} (${attrs.map(([n, t]) => `(${q(n)} ${q(t)})`).join(" ")}))))`))[0]
      : await this.add("DomainModels$DomainModel", mod, "/entities", { $Type: "DomainModels$Entity", name, attributes: attrs.map(([n, type]) => ({ name: n, type })) });
    const e = await this.until(`entity ${mod}.${name}`, async () => (await this.dm(mod)).entities.find((x) => x.name === name));
    const got = e.attributes.map((a) => `${a.name}:${a.type.$Type.replace(/^DomainModels\$|AttributeType$/g, "")}`).join(), want = attrs.map((a) => a.join(":")).join();
    if (got !== want) throw new Error(`entity ${name} landed with attributes ${got}, not ${want}`);
    return said;
  }
  async association(mod, name, parent, child) {
    const ents = async () => (await this.dm(mod)).entities, es = await ents(), at = (n) => es.findIndex((e) => e.name === n);
    if ((await this.dm(mod)).associations.some((a) => a.name === name)) return "already there";
    let said;
    if (this.script) {
      const read = (await this.lisp(`(read (DomainModels$DomainModel ${mod} :depth 2))`))[0], id = (n) => read.match(new RegExp(`\\(Entity \\(id "(\\w+)"\\) "${n}"`))?.[1];
      if (!id(parent) || !id(child)) throw new Error(`the domain model's read shows no id for ${parent} or ${child}: ${read.slice(0, 400)}`);
      said = (await this.lisp(`(update DomainModels$DomainModel ${mod} (insert (into (id "${await this.root("DomainModels$DomainModel", mod)}") associations) (Association (id "${id(parent)}") (id "${id(child)}") ${q(name)})))`))[0];
    } else said = await this.add("DomainModels$DomainModel", mod, "/associations", { $Type: "DomainModels$Association", name, parentEntity: `$id(/entities/${at(parent)})`, childEntity: `$id(/entities/${at(child)})` });
    const a = await this.until(`association ${mod}.${name}`, async () => (await this.dm(mod)).associations.find((x) => x.name === name));
    const now = await ents(), nm = (i) => now.find((e) => e.$ID === i)?.name;
    if (nm(a.parent) !== parent || nm(a.child) !== child) throw new Error(`association ${name} landed from ${nm(a.parent)} to ${nm(a.child)}, not ${parent} to ${child}`);
    return said;
  }
  async documentation(type, name, text) { // an update of something that's there
    const said = this.script ? (await this.lisp(`(update ${type} ${name} (set (id "${await this.root(type, name)}") :documentation ${q(text)}))`))[0]
      : await this.update(type, name, [{ path: "/documentation", operation: { type: "set", value: text } }]);
    await this.until(`the new documentation of ${name}`, async () => (await this.unit(type, name))?.documentation === text); return said;
  }

  // ---- a microflow, from the suite's mf-build in one proven version's form ----
  build(spec, form, extra = []) {
    const dir = fs.mkdtempSync(path.join(this.s.ws, "mf-")), f = path.join(dir, "spec.json"), out = path.join(dir, "out");
    fs.writeFileSync(f, JSON.stringify(spec));
    const r = this.s.node(path.join(AUTHOR, "mf-build.mjs"), ["--spec", f, "--version", form, "--mcp-port", String(this.s.port), ...extra, ...(extra.includes("--compare") ? [] : ["--out", out])]);
    return { ...r, has: (n) => fs.existsSync(path.join(out, n)), read: (n) => fs.readFileSync(path.join(out, n), "utf8"), wrote: fs.existsSync(out) };
  }
  async microflow(spec, form) {
    const name = `${spec.module}.${spec.name}`, b = this.build(spec, form);
    if (b.status !== 0) throw new Error(`mf-build: ${b.out.slice(0, 700)}`);
    if (this.script) {
      await this.lisp(b.read("create.lisp"));
      // the builder says which pass comes next, and asks for one more when a retrieve has a range or a sort
      for (let more = true; more;) {
        const u = this.build(spec, form, ["--update"]); if (u.status !== 0) throw new Error(`mf-build --update: ${u.out.slice(0, 700)}`);
        await this.lisp(u.read(u.has("finish.lisp") ? "finish.lisp" : "update.lisp")); more = /run --update once more/.test(u.out);
      }
    } else {
      await this.s.call("ped_create_document", JSON.parse(b.read("outline.json")));
      for (const o of JSON.parse(b.read("ops.json"))) await this.s.call("ped_update_document", o);
    }
    return this.until(`microflow ${name}`, () => this.unit("Microflows$Microflow", name));
  }
  async remove(type, name) { const u = await this.unit(type, name); if (u) await this.s.model.remove(u.$ID); }

  // the suite's own error check. docs: "Module" or "Type:Module.Doc"
  check(docs) {
    if (this.s.fake("ped_check_errors")) return { clean: true, errors: false, out: "CLEAN (broken on purpose: nothing was checked)" };
    const r = this.s.node(path.join(AUTHOR, "check-all.mjs"), ["--docs", docs.join(","), "--mcp-port", String(this.s.port), "--shape", this.shape(), "--retries", "3"]);
    return { clean: r.status === 0, errors: r.status === 1, out: r.out };
  }
  shape() {
    if (this.script) return "script";
    const t = this.s.tools.find((x) => x.name === "ped_check_errors"); if (!t) throw new NotPossible(`no ped_check_errors in the connection's tools: ${this.s.names.join(", ")}`);
    return t.inputSchema.properties.filters ? "filters" : "documents";
  }
}
export { q };
