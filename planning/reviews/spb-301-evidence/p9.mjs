// the suite's commit over the connection with a document taken for unsaved: refused, the question closed; saved; then it goes through
import { pathToFileURL } from "node:url"; import path from "node:path";
const { open } = await import(pathToFileURL("C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a49de58d19d55d5f7/plugins/mendix-agentic/lib/vc-connection.mjs"));
export default async ({ s, ui, say, flow, git, disk, wait, AUTO }) => {
  await wait(20); await flow("$Number * 3"); await disk("$Number * 3", 10); await wait(8);
  const go = async () => { const c = await open(s.port, { mpr: s.mpr }), done = s.watch(); let r; try { r = await c.commit("spb-301 probe"); } finally { say(`sign-in boxes declined: ${done()}`); } say(`vc_commit: ${JSON.stringify(r)}\n      HEAD: ${s.git("log", "-1", "--format=%h %s")}`); };
  await go(); ui("look"); const x = s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-ForCommit"]); say(`save-app.ps1 -ForCommit exit ${x.status}: ${x.out}`); await wait(8); await go(); await wait(20); say(`HEAD: ${s.git("log", "-1", "--format=%h %s")}; it holds: ${s.git("show", "--name-only", "--format=", "HEAD").replace(/\n/g, ", ").slice(0, 400)}`); git();
};
