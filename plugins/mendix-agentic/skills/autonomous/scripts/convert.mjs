// Converts a microflow to a nanoflow or back with Studio Pro's own command (convert-ui.ps1), the one step here
// with no model route, then reads the model back: a flow of the new kind that wasn't there before must exist with
// the expected name (Studio Pro swaps an MF_/NF_ prefix), and the old one must be gone. Refuses to report success
// otherwise, or if any other flow appeared or went. The build must be approved; convert-ui.ps1 checks it too. A flow in a Marketplace module converts too where Studio Pro offers it (SPB-034;
// 11.18.0 didn't for the one tried, SPB-258),
// with a WARNING line before and after: updating the module from the Marketplace undoes the conversion.
// Usage: node convert.mjs [--app <app>] <Module.Flow> microflow|nanoflow
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeGate } from "./approvals.mjs";
import { model } from "./model.mjs";
import { marketplaceWarning, otherFlowChanges, psErrorText } from "../../mendix-nanoflows/convert-flow.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let app = (await import("./approvals.mjs")).cfg.app; // the configured app (the workspace's, config.mjs)
const ai = args.indexOf("--app");
if (ai >= 0) { app = args[ai + 1]; args.splice(ai, 2); }
const [qname, to] = args;
const TYPE = { microflow: "Microflows$Microflow", nanoflow: "Microflows$Nanoflow" };
try {
  if (!qname || !TYPE[to]) throw new Error("Usage: node convert.mjs <Module.Flow> microflow|nanoflow");
  const gate = writeGate();
  if (!gate.ok) throw new Error(`REFUSED: ${gate.reason}. ${gate.fix}`);
  const [mod, name] = qname.split(".");
  const from = to === "nanoflow" ? "microflow" : "nanoflow";
  const m = model(app);
  const src = await m.byName(TYPE[from], qname); // refuse if it isn't a flow of the other kind
  const newName = /^(MF|NF)_/.test(name) ? (to === "nanoflow" ? "NF_" : "MF_") + name.slice(3) : name;
  // a flow of the new kind with the new name may already exist; then Studio Pro would pick another name, so refuse
  const existing = new Set((await m.list(TYPE[to])).map((u) => u.$ID));
  // every flow before the convert, to check afterwards that no other one changed
  const flows = async () => (await Promise.all(Object.values(TYPE).map(async (t) => (await m.list(t)).map((u) => ({ id: u.$ID, type: t, module: u.$ModuleName, name: u.name }))))).flat();
  const before = await flows();
  if ((await m.list(TYPE[to])).some((u) => u.$ModuleName === mod && u.name === newName)) throw new Error(`a ${to} ${mod}.${newName} already exists`);
  const mods = await m.list("Projects$Module");
  const modules = mods.map((u) => u.name).join(",");
  // the model service lists a module's fromAppStore and appStoreVersion (seen on 11.12.6)
  const warning = marketplaceWarning(mod, Object.fromEntries(mods.filter((u) => u.fromAppStore).map((u) => [u.name, u.appStoreVersion ?? ""])));
  if (warning) console.log(warning);
  let out;
  try {
    out = execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "convert-ui.ps1"),
      "-App", app, "-Module", mod, "-Name", name, "-To", to, "-Modules", modules, "-DocId", src.$ID, "-ModuleId", mods.find((u) => u.name === mod)?.$ID ?? ""], { encoding: "utf8" }).trim();
  } catch (e) {
    // show what the script did before failing: if it got as far as "invoked", the model may already have changed
    throw new Error(`${(e.stdout ?? "").trim()}\n${psErrorText(e.stderr) || e.message}`);
  }
  console.log(out);
  // read back from the model, retrying while Studio Pro finishes
  let made, gone;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    made = (await m.list(TYPE[to])).find((u) => u.$ModuleName === mod && u.name === newName && !existing.has(u.$ID));
    gone = !(await m.list(TYPE[from])).some((u) => u.$ID === src.$ID);
    if (made && gone) break;
  }
  // no other flow may have appeared or gone (another row converted instead of, or as well as, this one)
  const others = otherFlowChanges(before, await flows(), src.$ID, made?.$ID);
  const also = others.length ? `; other flows changed too: ${others.join(", ")} (check the model)` : "";
  if (!made || !gone || others.length) throw new Error(`after the convert: a new ${to} ${mod}.${newName} ${made ? "exists" : "is MISSING"}; the old ${from} ${gone ? "is gone" : "is STILL THERE"}${also}`);
  console.log(`read back: ${mod}.${newName} is a new ${to} (${made.$ID}); the ${from} ${qname} is gone; no other flow changed`);
  if (warning) console.log(warning);
} catch (e) { console.error(e.message); process.exit(1); }
