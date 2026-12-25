// first two fixes, simulated from the outside: does changeSet expose the old name / the module rename?
import * as h from "./h.mjs";
import { changeSet } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a3d62cac43ed38b69/plugins/mendix-agentic/skills/pre-commit-check/scripts/change-set.mjs";
const a=h.app();a.unit(h.JAVA,{$Type:"JavaActions$JavaAction",Name:"CheckAll",Documentation:""});a.unit(h.MODULE,{$Type:"Projects$ModuleImpl",Name:"Tools2"});
console.log((await changeSet({checkoutDir:a.checkout})).units.map(u=>[u.type,u.module,u.name,u.details]));
