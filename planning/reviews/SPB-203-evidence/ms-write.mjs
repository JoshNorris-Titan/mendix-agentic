// one model-service write (documentation of a module's domain model) through planning/tools/copy-client.mjs (proof copies only);
// prints whether the .mpr time moved within 15 s, i.e. whether the write saved itself
import fs from "node:fs";
import { copyClient } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/planning/tools/copy-client.mjs";
const [app, mpr, mod, text] = process.argv.slice(2);
const m = copyClient(app);
const t0 = fs.statSync(mpr).mtimeMs;
const dm = (await m.list("DomainModels$DomainModel")).find((u) => u.$ModuleName === mod || u.moduleName === mod || u.$QualifiedName === mod) ?? (await m.query({ elements: { type: "DomainModels$DomainModel", query: mod } }))?.elements?.[0];
if (!dm) throw new Error("no domain model " + mod);
await m.ops(dm.$ID, [{ type: "setProperty", unitId: dm.$ID, targetId: dm.$ID, propertyName: "documentation", value: text }]);
await new Promise((r) => setTimeout(r, 15000));
console.log(JSON.stringify({ unit: dm.$ID, write: "documentation = " + text, mprTimeMoved: fs.statSync(mpr).mtimeMs !== t0 }));
