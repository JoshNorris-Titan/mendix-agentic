// a made-up ticket in the test app's own workspace, so that gate-result.mjs and commit.mjs run as in a hands-off run; off: taken away again
import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
export const T = "T-301";
export function ticket(s, say, own) {
  const w = (f, t) => { f = path.join(s.ws, f); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }, st = ".claude/state/autonomous", cfg = path.join(s.ws, ".claude/mendix-project.json"), was = fs.readFileSync(cfg, "utf8");
  fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(was), tests: { unit: false } }, null, 1));
  w(`work/plans/${T}.md`, `# ${T} — a made-up ticket\n`); w(`${st}/current-ticket`, T); w(`${st}/tickets/${T}.json`, JSON.stringify({ side: [] }));
  const env = { ...s.env, MENDIX_WORKSPACE: s.ws }, node = (...a) => { const t = Date.now(), r = s.node(path.join(own, a[0]), a.slice(1), { env, timeout: 600 }); say(`${a.join(" ")} exit ${r.status} in ${((Date.now() - t) / 1000).toFixed(0)} s:\n${r.out}`); return r; };
  const rec = s.node("--input-type=module", ["-e", `const a = await import(${JSON.stringify(pathToFileURL(path.join(own, "approvals.mjs")).href)}); a.record(${JSON.stringify(T)}, "plan", a.planHash(${JSON.stringify(T)}), "test");`], { env }); if (rec.status) throw new Error(rec.out);
  return { node, gates: () => { const g = JSON.parse(fs.readFileSync(path.join(s.ws, st, "tickets", `${T}-gates.json`), "utf8")); say(`recorded: ${g["code-reviewer"]}${g["code-reviewer_note"] ? ` | note: ${g["code-reviewer_note"]}` : ""}`); return g; },
    off: () => { fs.writeFileSync(cfg, was); fs.rmSync(path.join(s.ws, `work/plans/${T}.md`), { force: true }); fs.rmSync(path.join(s.ws, st, "current-ticket"), { force: true }); for (const f of fs.readdirSync(path.join(s.ws, st, "tickets"))) if (f.startsWith(T)) fs.rmSync(path.join(s.ws, st, "tickets", f), { recursive: true, force: true }); } };
}
