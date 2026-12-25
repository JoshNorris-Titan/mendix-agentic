// a commit over the connection (vc_commit, 11.17 up) with the document still taken for unsaved; and an app with errors
import { pathToFileURL } from "node:url";
const { open } = await import(pathToFileURL("C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a49de58d19d55d5f7/plugins/mendix-agentic/lib/vc-connection.mjs"));
export default async ({ s, w, ui, say, flow, git, disk, save, wait, F }) => {
  say("--- 1. vc_commit, unsaved in Studio Pro's eyes"); await flow("$Number * 3"); await disk("$Number * 3", 10); ui("asks"); await wait(8);
  const c = await open(s.port, { mpr: s.mpr }); const done = s.watch(); let r; try { r = await c.commit("spb-301 probe"); } finally { say(`sign-in boxes declined: ${done()}`); }
  say(`vc_commit: ${JSON.stringify(r)}; the commit holds: ${s.git("show", "--name-only", "--format=%s", "HEAD").replace(/\n/g, ", ")}`); git(); ui("asks");
  say("--- 2. an app with errors: which comes first, the errors Warning or the question"); await flow("$Nothing * 3"); await wait(15); ui("commitlook"); save();
};
