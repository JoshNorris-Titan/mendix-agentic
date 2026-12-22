// Writes core.md (draft) from the suite's current core: the role names in, other text trimmed to fit. Changes nothing in plugins/.
import fs from "node:fs";
let s=fs.readFileSync("plugins/mendix-agentic/core.md","utf8").replace(/\r\n/g,"\n");
const sub=(a,b)=>{if(s.split(a).length!==2)throw new Error("not found once: "+a.slice(0,60));s=s.replace(a,()=>b);};
const a=s.indexOf("Work that changes something enters at Gate 1."), b=s.indexOf("- While building, write to Josh only as");
if(a<0||b<a)throw new Error("How work runs has moved");
s=s.slice(0,a)+`Work that changes something goes through seven roles, the same in every project, each a skill
(\`mendix-agentic:project-manager\` to \`release-manager\`):

- **Project Manager**: summary, acceptance criteria, questions. Stops for Josh.
- **UI/UX Designer**: the design, only when a screen changes. Stops for Josh.
- **Solution Architect**: the plan. Stops for Josh.
- **Developer**: builds. Stops only for his review-level pick.
- **Code Reviewer**, then **QA Tester**: run on.
- **Release Manager**: the summary. Stops for Josh.

"Auto-approve" given to the Project Manager lets the plan and review level through, never the design, unless the
plan finds something Josh hasn't seen (\`solution-architect\`). A project can leave out only the plan stop
(\`workflow.skip\`). Old names: Gate 1 is the first two roles, Gates 2 to 6 the other five in order.

- Don't skip a role or start the next one while waiting. Josh can opt out ("just do it", or naming a
  role) and work starts there. If nothing needs changing, the Project Manager's explanation is the answer.
`+s.slice(b);
sub("its skills, gates and this core","its skills, roles and this core");
sub("Gate deliverables still go out","Each role's deliverable still goes out");
sub("\nRun in the workspace, `node \"<suite>/lib/settings.mjs\" floor` lists the floor and the exceptions\nthe project has in effect (`<suite>` is the mendix-agentic plugin's folder).\n","\n`node \"<suite>/lib/settings.mjs\" floor` lists the floor and this project's exceptions (`<suite>`: this plugin's folder).\n");
sub("These hold in every project. A project's rules can make them stricter, never looser. Only a named\nsetting below loosens one, or Josh's word for that session only.","A project's rules can make these stricter, never looser. Only a named setting below loosens one, or Josh's\nword for that session. The first five have no such setting.");
s=s.replaceAll(/ No setting(?:\n  | )loosens(?:\n  | )this\./g,"");
fs.writeFileSync("planning/drafts/roles/core.md",s);
console.log("now",fs.readFileSync("plugins/mendix-agentic/core.md","utf8").length,"draft",s.length);
