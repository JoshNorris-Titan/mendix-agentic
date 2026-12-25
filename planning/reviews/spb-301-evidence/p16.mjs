// last round: a document open in a tab changed through the model service, gate-result.mjs code-reviewer green, QA's green, then commit.mjs through
// Studio Pro; twice, since the first time Studio Pro adds its own lines to this test app's .gitignore, which the review hasn't seen
import path from "node:path"; import { ticket, T } from "./ticket.mjs";
export default async ({ s, ui, say, flow, git, disk, wait }) => {
  if (!/SUB_Number_Double/.test(ui("look"))) ui("go:SUB_Number_Double");
  s.close(); s.git("switch", "-q", "-c", `ticket/${T}`); s.git("push", "-q", "-u", "origin", `ticket/${T}`); await s.open(); ui("look"); // as start.mjs does
  const t = ticket(s, say, path.join(s.vcSuite(), "skills/autonomous/scripts")), ok = [];
  try {
    for (const [i, value] of ["$Number * 3", "$Number * 4"].entries()) {
      say(`===== change ${i + 1}`); await flow(value); await disk(value, 10); await wait(5); git();
      say("--- 1. the review's green"); let a = t.node("gate-result.mjs", "code-reviewer", "green"), g = t.gates()["code-reviewer"]; git();
      if (!i && /^red: saved only now, not reviewed: \.gitignore \([^)]*\)\. /.test(g)) { say(s.git("diff", ".gitignore")); say("--- 1b. again, .gitignore reviewed"); a = t.node("gate-result.mjs", "code-reviewer", "green"); g = t.gates()["code-reviewer"]; }
      say("--- 2. QA's"); const q = t.node("gate-result.mjs", "qa-tester", "green");
      say("--- 3. the commit"); const c = t.node("commit.mjs", "--via", "studio-pro"); git();
      say(`HEAD: ${s.git("log", "-1", "--format=%h %s")}; holds: ${s.git("show", "--name-only", "--format=", "HEAD").replace(/\n/g, ", ").slice(0, 300)}`);
      ok.push(a.status === 0 && g === "green" && q.status === 0 && c.status === 0);
    }
    say(ok.every(Boolean) ? "AS WANTED: green, and the commit went through, both times" : `NOT AS WANTED: ${ok}`);
  } finally { t.off(); }
};
