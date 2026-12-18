// runs only doctor() (no app/Studio Pro check) for a workspace: node doc-run.mjs <doctor module> <workspace>
import { pathToFileURL } from "node:url";
const [mod, ws] = process.argv.slice(2);
const { doctor } = await import(pathToFileURL(mod).href);
const { readProject } = await import(pathToFileURL(mod.replace(/workspace-doctor\.mjs$/, "lib/workspace.mjs")).href);
const r = doctor(ws, readProject(ws));
console.log(`# ${ws}`); for (const l of r.lines.filter((l) => /checkout|^==/.test(l))) console.log(l);
console.log(`${r.bad} warning(s) from the file checks`);
