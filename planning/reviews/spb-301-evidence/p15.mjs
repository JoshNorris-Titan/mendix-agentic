// last round, 11.12.2: a connection write still only in memory, then gate-result.mjs code-reviewer green: red, the file named; green the second time
import path from "node:path"; import { ticket } from "./ticket.mjs";
export default async ({ s, w, ui, say, git, disk, G }) => {
  const t = ticket(s, say, path.join(s.vcSuite(), "skills/autonomous/scripts"));
  try {
    await w.documentation("Microflows$Microflow", G, "spb301-conn"); await disk("spb301-conn", 8, "connection write, before a save"); git();
    say("--- 1. the review's green"); const a = t.node("gate-result.mjs", "code-reviewer", "green"), r = t.gates()["code-reviewer"]; await disk("spb301-conn", 1, "after it"); git(); say(s.git("diff", ".gitignore"));
    say("--- 2. again"); const b = t.node("gate-result.mjs", "code-reviewer", "green"), g = t.gates()["code-reviewer"]; ui("look");
    say(a.status === 1 && /^red: saved only now, not reviewed: .*mprcontents\/.*\.mxunit/.test(r) && b.status === 0 && g === "green" ? "AS WANTED: red naming the file, then green" : "NOT AS WANTED");
  } finally { t.off(); }
};
