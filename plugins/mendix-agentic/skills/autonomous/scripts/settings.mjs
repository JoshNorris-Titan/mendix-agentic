// App-level settings and Java actions with no person, through the model service (model.mjs) (SPB-040).
//   after-startup <Module.Microflow> | none            the flow that runs when the app starts (Runtime settings);
//                                                      it must return a Boolean
//   timezone <Area/City> [--scheduled]                 the default time zone (or the scheduled events' one)
//   theme-order <Module,Module,...>                    the theme module order (App Settings > Theme)
//   config-add <Name> [--port N]                       a run configuration, copied from the first one, on its own ports
//   config-remove <Name>                               a run configuration (never the last one)
//   config-constant <Config> <Module.Constant> <value> a constant's value in that configuration (shared value)
//   java-action <Module.Name> [--param Name:Type ...] [--returns Type]
//                                                      a Java action; Type is String, Integer, Long, Decimal,
//                                                      Boolean or DateTime (default return: Boolean, like Studio Pro)
//   show                                               after-startup flow, configurations and their constants
// The Java action's .java file appears when the app is next built (SPB-068).
// Every write is read back and compared; a mismatch fails (model.mjs expect()).
// Usage: node settings.mjs [--app <app>] <command> ...   Writes need Gate 3 open. Check with `mx check` after.
import crypto from "node:crypto";
import { expect, freshIds, model } from "./model.mjs";

const id = () => crypto.randomUUID();
const TYPES = ["String", "Integer", "Long", "Decimal", "Boolean", "DateTime"];
const args = process.argv.slice(2);
let app = (await import("./approvals.mjs")).cfg.app; // the configured app (the workspace's, config.mjs)
const ai = args.indexOf("--app");
if (ai >= 0) { app = args[ai + 1]; args.splice(ai, 2); }
const opts = (name) => args.flatMap((x, i) => (x === `--${name}` ? [args[i + 1]] : []));
const m = model(app);
const settings = async () => m.get((await m.list("Settings$ProjectSettings"))[0].$ID);
const part = (s, type) => { const p = s.settingsParts.find((x) => x.$Type === type); if (!p) throw new Error(`no ${type}`); return p; };
const codeType = (t) => {
  if (!TYPES.includes(t)) throw new Error(`type is one of ${TYPES.join(", ")}`);
  return { $ID: id(), $Type: `CodeActions$${t}Type` };
};

const [cmd, a, b, c] = args;
try {
  if (cmd === "after-startup") {
    const s = await settings(), rt = part(s, "Settings$RuntimeSettings");
    const value = a === "none" ? "" : a;
    // refuse an unknown microflow, and one that doesn't return a Boolean: Studio Pro won't run the app with it (CE0142)
    if (value) {
      const mf = await m.byName("Microflows$Microflow", value);
      if (mf.microflowReturnType?.$Type !== "DataTypes$BooleanType") throw new Error(`${value} returns ${mf.microflowReturnType?.$Type?.replace("DataTypes$", "")}; an after-startup flow must return a Boolean (CE0142)`);
    }
    await m.ops(s.$ID, [{ type: "setProperty", unitId: s.$ID, targetId: rt.$ID, propertyName: "afterStartupMicroflow", value }]);
    const got = part(await settings(), "Settings$RuntimeSettings").afterStartupMicroflow;
    expect("the after-startup flow", got, value);
    console.log(`after-startup flow: ${got || "(none)"}`);
  } else if (cmd === "timezone") {
    // an IANA name such as Europe/Amsterdam; --scheduled sets the scheduled events' time zone instead (SPB-022)
    if (!/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$|^Etc\/UTC$/.test(a ?? "")) throw new Error("give an IANA time zone, e.g. Europe/Amsterdam");
    try { new Intl.DateTimeFormat("en", { timeZone: a }); } catch { throw new Error(`unknown time zone ${a}`); }
    const s = await settings(), rt = part(s, "Settings$RuntimeSettings");
    const prop = args.includes("--scheduled") ? "scheduledEventTimeZoneCode" : "defaultTimeZoneCode";
    await m.ops(s.$ID, [{ type: "setProperty", unitId: s.$ID, targetId: rt.$ID, propertyName: prop, value: a }]);
    const got = part(await settings(), "Settings$RuntimeSettings")[prop];
    expect(prop, got, a);
    console.log(`${prop}: ${got}`);
  } else if (cmd === "theme-order") {
    // the order of theme modules (App Settings > Theme), a comma-separated list of module names (SPB-022)
    const order = (a ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const mods = new Set((await m.list("Projects$Module")).map((u) => u.name));
    const unknown = order.filter((x) => !mods.has(x));
    if (unknown.length) throw new Error(`no module ${unknown.join(", ")}`);
    const s = await settings(), ui = part(s, "Settings$WebUIProjectSettingsPart");
    // the list holds Settings$ThemeModuleEntry elements ({moduleName}), not names (ped_get_schema): remove the old
    // entries, then create and insert one per module
    const ops = ui.themeModuleOrder.map((e) => ({ type: "removeElement", unitId: s.$ID, elementId: e.$ID }));
    order.forEach((moduleName, index) => {
      const el = { $ID: id(), $Type: "Settings$ThemeModuleEntry", moduleName };
      ops.push({ type: "createElement", element: el }, { type: "insertElement", unitId: s.$ID, targetId: ui.$ID, propertyName: "themeModuleOrder", index, elementId: el.$ID });
    });
    await m.ops(s.$ID, ops);
    const got = part(await settings(), "Settings$WebUIProjectSettingsPart").themeModuleOrder.map((e) => e.moduleName);
    expect("the theme module order", got, order);
    console.log(`theme module order: ${got.join(", ") || "(none)"}`);
  } else if (cmd === "config-add") {
    const s = await settings(), cs = part(s, "Settings$ConfigurationSettings");
    if (cs.configurations.some((x) => x.name === a)) throw new Error(`configuration ${a} already exists`);
    // default: 10 above the highest runtime or admin port in use, so it can't land on another configuration's admin port
    const used = cs.configurations.flatMap((x) => [x.runtimePortNumber, x.adminPortNumber]);
    const port = opts("port")[0] !== undefined ? Number(opts("port")[0]) : Math.max(...used) + 10;
    if (!Number.isInteger(port) || port < 1024 || port > 65524) throw new Error("--port is a whole number from 1024 to 65524");
    if (used.includes(port) || used.includes(port + 10)) throw new Error(`port ${port} or ${port + 10} is already used by a configuration`);
    const conf = freshIds({ ...cs.configurations[0], name: a, runtimePortNumber: port, adminPortNumber: port + 10,
      applicationRootUrl: `http://localhost:${port}/`, constantValues: [], customSettings: [] });
    await m.ops(s.$ID, [{ type: "createElement", element: conf },
      { type: "insertElement", unitId: s.$ID, targetId: cs.$ID, propertyName: "configurations", index: cs.configurations.length, elementId: conf.$ID }]);
    const added = part(await settings(), "Settings$ConfigurationSettings").configurations.find((x) => x.name === a);
    expect(`configuration ${a}`, added && [added.runtimePortNumber, added.adminPortNumber], [port, port + 10]);
    console.log(`configuration ${a} added on port ${port}`);
  } else if (cmd === "config-remove") {
    const s = await settings(), cs = part(s, "Settings$ConfigurationSettings");
    const conf = cs.configurations.find((x) => x.name === a);
    if (!conf) throw new Error(`no configuration ${a}`);
    if (cs.configurations.length === 1) throw new Error("that's the last configuration; an app needs one");
    await m.ops(s.$ID, [{ type: "removeElement", unitId: s.$ID, elementId: conf.$ID }]);
    expect(`configuration ${a} still there`, part(await settings(), "Settings$ConfigurationSettings").configurations.some((x) => x.name === a), false);
    console.log(`configuration ${a} removed`);
  } else if (cmd === "config-constant") {
    const s = await settings(), cs = part(s, "Settings$ConfigurationSettings");
    const conf = cs.configurations.find((x) => x.name === a);
    if (!conf) throw new Error(`no configuration ${a}`);
    await m.byName("Constants$Constant", b); // refuse an unknown constant
    // an existing value for that constant is replaced in place
    const at = conf.constantValues.findIndex((v) => v.constant === b);
    // removeElement takes the element itself (the shape Studio Pro's editors send), not a list position
    const ops = at >= 0 ? [{ type: "removeElement", unitId: s.$ID, elementId: conf.constantValues[at].$ID }] : [];
    const cv = { $ID: id(), $Type: "Settings$ConstantValue", constant: b, sharedOrPrivateValue: { $ID: id(), $Type: "Settings$SharedValue", value: c ?? "" } };
    ops.push({ type: "createElement", element: cv },
      { type: "insertElement", unitId: s.$ID, targetId: conf.$ID, propertyName: "constantValues", index: at >= 0 ? at : conf.constantValues.length, elementId: cv.$ID });
    await m.ops(s.$ID, ops);
    const vals = part(await settings(), "Settings$ConfigurationSettings").configurations.find((x) => x.name === a).constantValues.filter((v) => v.constant === b);
    expect(`${a}: ${b}`, vals.map((v) => v.sharedOrPrivateValue?.value), [c ?? ""]);
    console.log(`${a}: ${b} = ${JSON.stringify(c ?? "")}`);
  } else if (cmd === "java-action") {
    const [mod, name] = a.split(".");
    const params = opts("param").map((p) => {
      const [pn, pt] = p.split(":");
      return { $ID: id(), $Type: "JavaActions$JavaActionParameter", name: pn, description: "", category: "", isRequired: true,
        actionParameterType: { $ID: id(), $Type: "CodeActions$BasicParameterType", type: codeType(pt) } };
    });
    // the shape of a Java action read from the throwaway (FeedbackModule.ValidateEmail), SPB-040
    const unit = { $ID: id(), $Type: "JavaActions$JavaAction", name, documentation: "", excluded: false, exportLevel: "Hidden",
      actionTypeParameters: [], actionParameters: params, actionReturnType: codeType(opts("returns")[0] ?? "Boolean"),
      modelerActionInfo: null, actionDefaultReturnName: "ReturnValueName" };
    await m.create(unit, mod);
    const made = await m.byName("JavaActions$JavaAction", a);
    expect(`${a}'s parameters`, made.actionParameters.map((p) => `${p.name}:${p.actionParameterType?.type?.$Type}`), params.map((p) => `${p.name}:${p.actionParameterType.type.$Type}`));
    expect(`${a}'s return type`, made.actionReturnType?.$Type, unit.actionReturnType.$Type);
    console.log(`Java action ${a} created (${made.$ID}) with ${params.length} parameter(s), returns ${unit.actionReturnType.$Type.replace("CodeActions$", "")}`);
  } else if (cmd === "show") {
    const s = await settings();
    const rt = part(s, "Settings$RuntimeSettings");
    console.log(`after-startup flow: ${rt.afterStartupMicroflow || "(none)"}; time zone: ${rt.defaultTimeZoneCode || "(none)"}; scheduled events: ${rt.scheduledEventTimeZoneCode}`);
    console.log(`theme module order: ${part(s, "Settings$WebUIProjectSettingsPart").themeModuleOrder.map((e) => e.moduleName).join(", ") || "(none)"}`);
    for (const conf of part(s, "Settings$ConfigurationSettings").configurations)
      console.log(`configuration ${conf.name}: port ${conf.runtimePortNumber}, constants ${conf.constantValues.map((v) => `${v.constant}=${JSON.stringify(v.sharedOrPrivateValue?.value)}`).join(", ") || "(none)"}`);
  } else {
    throw new Error("Usage: see the header of settings.mjs");
  }
} catch (e) { console.error(e.message); process.exit(1); }
