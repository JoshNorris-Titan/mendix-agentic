// An environment's settings, start and stop, scaling and tags, and the app's webhooks (SPB-268). lib/portal.mjs plans, shows and runs
// these like any other change; `t` is described at the top of lib/portal-deploy.mjs.
//
//   * Settings: Mendix's docs only say to send back the whole list that was read, so that is what is sent, with only the asked values
//     changed. It fits both an API that wants everything and one that takes a part. Everything is read again and compared.
//   * A value that may be a secret comes from a text file, never from a command. The plan, changes.jsonl, the output and errors hold "(hidden)" and
//     a slow fingerprint of it; the value itself is only in memory (`kept`). Mendix's own words about a refused setting or webhook
//     could repeat it, so only its status and error code are passed on.
//   * Nothing here restarts an app unasked. A stop, a start, a scaling, a tag and a webhook are sent once; when an answer is lost, a look decides.
//   * A webhook has no environment: it holds for Production too, so every change to one asks.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { REAL, appSwitch, errorCode, final, is, no, realData, realSays, settingsSay, unsure, until, waitingSettings } from "./portal-deploy.mjs";
import { inRepository, notFree } from "./portal-backups.mjs";
import { RANDOM, SECRET_NAME, bare, cellMeans, mayBeSecret, sameCell } from "./portal-hide.mjs";
export const VALUE = /^[^\0]{0,20000}$/, FILE = /^[^\r\n"<>|?*]{1,400}$/, NAME = /^[\w.\-*:]{1,200}$/, YES = /^yes$/, YES_NO = /^(yes|no)$/;
export const TAG = /^\S(?:[^\r\n]{0,98}\S)?$/, HOOK = /^[\w -]{1,100}$/, HOOK_NAME = /^\w[\w ]{0,99}$/, EVENTS = /^[a-z][\w.-]*(?:,[a-z][\w.-]*)*$/i;
export const HOOK_ARGS = { name: { pattern: HOOK_NAME }, url: { pattern: /^\S{1,2000}$/ }, "url-from": { pattern: FILE }, events: { pattern: EVENTS }, active: { pattern: YES_NO }, "secret-from": { pattern: FILE }, "headers-from": { pattern: FILE } };
export const INSTANCES = /^[1-9]\d?$/, MEMORY = /^\d{4,5}$/;

const kept = new WeakMap();   // facts -> the values themselves; facts are written to disk, this isn't
const said = (e) => {   // what may be passed on when a request held a secret
  if (!e.status) return e.message;
  let params = [];
  try { params = (JSON.parse(e.body).error["invalid-params"] ?? []).map((p) => String(p.name)).filter((n) => /^[A-Za-z][\w.[\]]{0,40}$/.test(n)); } catch { /* none */ }
  const c = errorCode(e), code = /^[A-Z_]{3,60}$/.test(c) ? c : null;
  return `Mendix answered ${e.status}${code ? ` ${code}` : ""}${params.length ? ` (about: ${params.join(", ")})` : ""}`;
};
const lostNote = (lost) => (lost ? ` An answer from Mendix was lost on the way: ${lost}.` : "");
const end = (ok, ...l) => ({ ok, line: l.filter(Boolean).join("\n") });
const wording = (t, what, text, quiet = false) => { const bad = t.forbidden(text); if (bad.length) no(quiet ? `${what} has a word in it that this project doesn't allow in the Portal. Give another one, or Josh can set it in the Portal himself.` : `${what} has ${bad.map((w) => `"${w}"`).join(", ")} in it, which this project doesn't allow in the Portal. Word it differently.`); };

// ---- values that may be a secret ----
const text = (v) => (v === null || v === undefined ? "" : String(v));
// at most the host of an address, Mendix's own included; nothing of anything else
function hostOf(s) {
  let u; try { u = new URL(s); } catch { return "(hidden)"; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || /\s/.test(s) || RANDOM.test(u.host)) return "(hidden)";
  return u.pathname === "/" && !u.search && !u.hash ? u.origin : `${u.origin}/(hidden)`;
}
function show(name, v, more = false, type = null) {
  const s = text(v);
  if (s === "") return "(blank)";
  if (!mayBeSecret(name, s, more, type)) return s.length > 300 ? `${JSON.stringify(s.slice(0, 300))}... (${s.length} characters)` : JSON.stringify(s);
  return more || SECRET_NAME.test(name) ? "(hidden)" : hostOf(s);
}
// slow on purpose: a plan is on disk, and a short password's plain fingerprint can be guessed
const mark = (name, v) => crypto.scryptSync(text(v), `portal:${name}`, 12).toString("hex");
// Mendix can mask a constant in the Portal; whether a token then reads stars isn't documented. Sending those back would replace the real value.
// Some services mask only a part ("****1234").
const masked = (v) => /^[*•●]{3}|[*•●]{3}$/.test(text(v).trim());
const UTF8 = new TextDecoder("utf-8", { fatal: true });   // and it leaves a byte order mark out
function readText(what, file) {
  const b = fs.readFileSync(file); let s = null;
  try { s = UTF8.decode(b); } catch { /* said below */ }
  if (s === null || s.includes("\0")) no(`${what} isn't saved as UTF-8, so its letters could come out wrong. In Notepad: File, Save as, and pick "UTF-8" under Encoding.`);
  return s;
}
function readFrom(what, file) {
  const full = path.resolve(file), repo = inRepository(path.dirname(full));
  if (repo) no(`the file for ${what} is inside a repository (${repo}), where it could be committed. Keep it outside, for example in the Windows user folder.`);
  let s;
  try { if (fs.statSync(full).size > 100000) no(`the file for ${what} is too big for a value.`); s = readText(`the file for ${what}`, full); } catch (e) { if (e.refuse) throw e; no(`the file for ${what} couldn't be read (${e.code}).`); }
  s = s.replace(/\r?\n$/, "");
  if (!s.trim()) no(`the file for ${what} is empty.`);
  return s;
}

// ---- settings ----
const KINDS = { constant: ["Constants", "Constant"], event: ["ScheduledEvents", "Scheduled event"], setting: ["CustomSettings", "Custom runtime setting"] };
const ASIDE = "Mendix doesn't let a token set environment variables; those are set in the Portal.";
function asked(v) {
  const one = Object.keys(KINDS).filter((k) => v[k] !== undefined);
  if (v.changes !== undefined) {
    if (one.length || v.value !== undefined || v["value-from"] || v.remove) no("give either --changes with a file, or one setting; not both.");
    let j;
    try { j = JSON.parse(readText("the file with the changes", v.changes)); } catch (e) { if (e.refuse) throw e; no(`the file with the changes ${e.code ? `couldn't be read (${e.code})` : "isn't JSON"}.`); }   // never the parser's words: they quote the file
    if (!Array.isArray(j) || !j.length || j.length > 100) no("the file with the changes has to hold a list of 1 to 100 changes.");
    return j.map((x) => {
      if (x && typeof x === "object" && ("variable" in x || "environmentVariable" in x)) no(ASIDE);
      const kinds = Object.keys(KINDS).filter((k) => typeof x?.[k] === "string"), odd = Object.keys(x ?? {}).filter((k) => !(k in KINDS) && !["value", "valueFrom", "remove"].includes(k));
      if (kinds.length !== 1 || odd.length) no("each change in the file names one constant, event or setting, with a value, a valueFrom (a file) or remove.");
      if (x.value !== undefined && !["string", "number", "boolean"].includes(typeof x.value)) no("a value in the file has to be text, a number, or true or false.");
      if (x.valueFrom !== undefined && typeof x.valueFrom !== "string") no("valueFrom in the file has to be the path of a file.");
      return { kind: kinds[0], name: x[kinds[0]], value: x.value === undefined ? undefined : String(x.value), from: x.valueFrom && path.resolve(path.dirname(v.changes), x.valueFrom), remove: x.remove === true };
    });
  }
  if (one.length !== 1) no(`name one --constant, --event or --setting, or give several with --changes. ${ASIDE}`);
  return [{ kind: one[0], name: v[one[0]], value: v.value, from: v["value-from"], remove: v.remove === "yes" }];
}
function fits(kind, item, value, name) {
  const type = String(item?.DataType ?? "");
  if (kind !== "constant") return;
  const bad = /bool/i.test(type) ? !/^(true|false)$/.test(value) && "true or false" : /int|long/i.test(type) ? !/^-?\d+$/.test(value) && "a whole number" : /decimal|float/i.test(type) ? !/^-?\d+(\.\d+)?$/.test(value) && "a number" : false;
  if (bad) no(`${name} has to be ${bad}.`);
}
// A constant can come without a value, or with null (one on a real environment has no such field). It goes back exactly so;
// afterwards both mean the same, and "" is something else.
const NONE = Symbol("no value");
const valueOf = (x) => (x.Value === undefined || x.Value === null ? NONE : text(x.Value));
const every = (s) => new Map(Object.entries(KINDS).flatMap(([kind, [list]]) => (s?.[list] ?? []).map((x) => [`${kind} ${x.Name}`, valueOf(x)])));
const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
export async function prepareSettings(t, v, env, production) {
  await notFree(t, "Mendix gives a token none of its settings.");
  const args = { ...v, ...(v["value-from"] ? { "value-from": path.resolve(v["value-from"]) } : {}), ...(v.changes ? { changes: path.resolve(v.changes) } : {}) };
  const state = String((await t.part("status", {})).Status).toLowerCase(), now = await t.read("settings", {}, env.name), next = structuredClone(now), reg = readRegister(t.workspace);
  if (!Array.isArray(now?.Constants) && !Array.isArray(now?.ScheduledEvents)) no("Mendix's answer holds no list of settings, so nothing can be sent back safely.");
  const changes = [], raw = [], already = [], seen = new Set();
  for (const a of asked(args)) {
    const [list, word] = KINDS[a.kind];
    if (!NAME.test(a.name)) no(`that isn't the name of a ${word.toLowerCase()}.`);
    const item = (next[list] ??= []).find((x) => x.Name === a.name);
    if (!item && a.kind !== "setting") no(`${env.name} has no ${word.toLowerCase()} called ${a.name}. A new one is there only after the deploy that brings it.`);
    if (seen.has(`${a.kind} ${a.name}`)) no(`${a.name} is named twice.`);
    seen.add(`${a.kind} ${a.name}`);
    if ([a.value !== undefined, !!a.from, a.remove].filter(Boolean).length !== 1) no(`${a.name} needs one new value: a value, a file with it${a.kind === "setting" ? ", or remove" : ""}.`);
    if (a.remove && a.kind !== "setting") no(`${a.name} belongs to the build, so it can't be removed. A constant can be made blank with an empty value.`);
    if (a.remove && !item) no(`${env.name} has no custom runtime setting called ${a.name}.`);
    let value = a.from ? readFrom(a.name, a.from) : a.value;
    if (a.kind === "event") {
      value = { on: "Enabled", enabled: "Enabled", off: "Disabled", disabled: "Disabled" }[String(value).toLowerCase()] ?? no(`${a.name} is a scheduled event: its value is on or off.`);
    }
    if (!a.remove && !VALUE.test(value)) no(`the new value of ${a.name} isn't one that can be sent.`);
    const secret = a.kind !== "event" && (!!a.from || reg?.secret(a.name, env.name)), type = a.kind === "setting" ? "custom" : item?.DataType, may = (x) => a.kind !== "event" && mayBeSecret(a.name, x, secret, type), hidden = may(value) || may(item?.Value);
    if (!a.from && !a.remove && may(value)) no(`the new value of ${a.name} may be a secret, so it is only taken from a text file with nothing else in it (--value-from "<file>", or valueFrom in a changes file).`);
    if (!a.remove) {
      if (text(value) === text(item?.Value) && item) { already.push(a.name); continue; }
      if (a.kind === "setting" || value !== "") fits(a.kind, item, value, a.name); else if (!/string/i.test(item.DataType ?? "string")) no(`${a.name} can't be blank.`);
      if (!item) wording(t, "the setting's name", a.name);
      if (a.kind !== "event") wording(t, `the new value of ${a.name}`, value, may(value));
    }
    const s = (x) => (a.kind === "event" ? (is(x, "Enabled") ? "on" : "off") : x === null || x === undefined ? "(no value)" : show(a.name, x, secret, type));
    const waits = item?.DeployedValue !== undefined && text(item.DeployedValue) !== text(item.Value);
    changes.push({ kind: a.kind, name: a.name, word, hidden, was: item ? s(item.Value) : null, will: a.remove ? null : s(value), runs: waits ? s(item.DeployedValue) : null,
      deletes: a.remove || (value === "" && text(item?.Value) !== ""), prints: hidden || Math.max(text(item?.Value).length, text(value).length) > 300 ? [mark(a.name, item?.Value), mark(a.name, value)] : null });
    raw.push({ kind: a.kind, name: a.name, value: a.remove ? null : value, secret: may(value), hidden, type });
    if (a.remove) next[list] = next[list].filter((x) => x !== item); else if (item) item.Value = value; else next[list].push({ Name: a.name, Value: value });
  }
  if (!changes.length) no(`${already.join(", ")} already ${already.length === 1 ? "has that value" : "have those values"} in ${env.name}, so there is nothing to change.`);
  const mine = new Set(raw.map((c) => `${c.kind} ${c.name}`)), others = [...every(now).keys()].filter((k) => !mine.has(k));
  const rest = Object.entries(KINDS).flatMap(([kind, [list]]) => (next[list] ?? []).filter((x) => !mine.has(`${kind} ${x.Name}`)));
  const unseen = rest.filter((x) => masked(x.Value)).map((x) => x.Name), empty = rest.filter((x) => typeof valueOf(x) === "symbol").map((x) => x.Name);
  if (unseen.length) no(`Mendix doesn't show the whole value of ${unseen.join(", ")} (it shows stars). All settings are sent back together, so that could replace the real value. Change this in the Portal.`);
  const given = changes.some((c) => c.kind === "event" && c.will === "on") ? realData(t, env) : null;
  const of = (k) => others.filter((x) => x.startsWith(`${k} `)).length;
  const facts = { args, production, state, changes, already, given, empty, others: { constants: of("constant"), events: of("event"), settings: of("setting") },
    yes: [changes.some((c) => c.deletes) && "it deletes a setting's value", given && REAL].filter(Boolean).join(", and ") || null };
  kept.set(facts, { now, next, raw });
  return facts;
}
export const settingsSays = (v, f) => [
  ...f.changes.map((c) => `${c.word} ${c.name}: ${c.will === null ? `REMOVED (it was ${c.was})` : `${c.was ?? "not there yet"} -> ${c.will}`}${c.runs ? ` (the app still runs with ${c.runs})` : ""}`),
  ...(f.changes.some((c) => c.kind === "setting" && c.was === null) ? ["Mendix's docs don't say whether a new custom runtime setting can be added this way; it is looked at afterwards"] : []),
  ...(f.changes.some((c) => c.hidden) ? ["A hidden value isn't shown or kept anywhere here. Going back means giving the old one again"] : []),
  ...(f.given ? [`${realSays(v.env, f)}. A scheduled event that is on works on it from the next start`] : []),
  ...(f.already.length ? [`Already so, and left alone: ${f.already.join(", ")}`] : []),
  `Everything else stays as it is (${count(f.others.constants, "constant")}, ${count(f.others.events, "scheduled event")}, ${count(f.others.settings, "custom runtime setting")}). Mendix gets the whole list back with only this changed, and all of it is read again afterwards`,
  ...(f.empty.length ? [`Without a value in Mendix, and sent back exactly as it came: ${f.empty.join(", ")}`] : []),
  f.state === "running" ? "It needs a restart to take effect. This doesn't restart the app" : "It takes effect at the next start. This doesn't start the app",
];
export async function runSettings(t, v, env, f) {
  const { now, next, raw } = kept.get(f), want = every(next), before = every(now), mine = new Set(raw.map((c) => `${c.kind} ${c.name}`));
  const names = (l) => l.map((k) => k.slice(k.indexOf(" ") + 1)).join(", ");
  const loose = (x) => (typeof x === "symbol" ? "" : x), equal = (k, a, b) => (mine.has(k) ? loose(a) === loose(b) : a === b);   // blank may come back as no value
  const compare = async () => {
    const got = every(await t.read("settings", {}, env.name)), keys = [...new Set([...want.keys(), ...got.keys(), ...before.keys()])];
    const off = keys.filter((k) => !equal(k, got.get(k), want.get(k))), stars = off.filter((k) => mine.has(k) && typeof got.get(k) === "string" && masked(got.get(k)));
    return { stars, missing: off.filter((k) => mine.has(k) && !stars.includes(k)), others: off.filter((k) => !mine.has(k)), same: keys.every((k) => equal(k, got.get(k), before.get(k))) };
  };
  const blind = (c) => (c.stars.length ? ` Mendix shows only stars for ${names(c.stars)}, so that can't be read back.` : "");
  let lost = null, last = null;
  try { await t.step("Change the settings", async () => { try { await t.part("settings-write", { body: JSON.stringify(next) }); } catch (e) { if (!unsure(e)) throw e; lost = said(e); } }); } catch (e) {
    let seen = "The settings couldn't be read again: look before trying again.";
    try { const c = await compare(); seen = `${!c.same ? `But the settings aren't what they were${c.others.length ? `; look at ${names(c.others)}` : ""}.` : c.stars.length ? "Nothing that can be read was changed." : "Nothing was changed."}${blind(c)}`; } catch { /* said */ }
    const why = { CUSTOM_SETTING_NOT_SUPPORTED: " Mendix doesn't let that custom runtime setting be set.", CONSTANT_NOT_FOUND: " It says a constant isn't there." }[errorCode(e)] ?? "";
    return end(false, `Mendix refused it: ${said(e)}.${why}`, seen);
  }
  try {
    await t.step("Read everything back", () => until(t, 2, "Reading it back", async () => { last = await compare(); return last.missing.length || last.others.length ? undefined : true; }));
  } catch (e) {
    if (!last) return end(false, `${lost ? "It isn't known whether the settings were changed." : "Mendix took it, but the settings couldn't be read again."}${lostNote(lost)} Look before trying again.`);
    const same = last.same && !last.stars.length, fine = [...mine].filter((k) => !last.missing.includes(k) && !last.stars.includes(k));
    return end(false, same ? `${lost ? "The settings are as they were." : "Mendix took it, but the settings are as they were."}${lostNote(lost)} It wasn't sent twice.` : lost && `${lostNote(lost).trim()} It wasn't sent twice.`,
      !same && (last.missing.length ? `Not changed as asked: ${names(last.missing)}.` : fine.length && `Changed as asked: ${names(fine)}.`),
      blind(last).trim(),
      !same && last.others.length && `OTHER SETTINGS ARE DIFFERENT NOW: ${names(last.others)}. Someone may have changed them at the same moment, or Mendix did. Tell Josh before anything else, and before a restart.`,
      ...(last.missing.length || (lost && last.stars.length) ? [] : registerLines(readRegister(t.workspace), env.name, raw)));
  }
  if (last.stars.length) return end(false, `${lost ? "It isn't known whether Mendix took it" : "Mendix took it"}, but it shows only stars for ${names(last.stars)}, so that can't be read back. ${mine.size > last.stars.length ? "The other changes are as asked, and every" : "Every"} other setting is as it was.${lostNote(lost)} It wasn't sent twice.`,
    ...(lost ? [] : registerLines(readRegister(t.workspace), env.name, raw)));
  return end(true, `${f.changes.length === 1 ? "The setting is" : `All ${f.changes.length} settings are`} changed in ${env.name}, and every other setting is as it was.${lostNote(lost)}`,
    f.state === "running" ? `It isn't in effect yet: the app needs a restart, and wasn't restarted (plan app-restart --env "${env.name}").` : "It takes effect at the next start.",
    ...registerLines(readRegister(t.workspace), env.name, raw));
}

// ---- the project's environment register (docs/environment-register.md; the starter's template says how it is written) ----
const REGISTER = "docs/environment-register.md";
function readRegister(workspace) {
  let lines;
  try { lines = fs.readFileSync(path.join(workspace, REGISTER), "utf8").split(/\r?\n/); } catch { return null; }
  const table = (heading) => {
    let i = lines.findIndex((l) => is(l.trim(), `## ${heading}`));
    const rows = [];
    if (i >= 0) for (i++; i < lines.length && !lines[i].startsWith("## "); i++) {
      if (lines[i].trim().startsWith("|")) rows.push({ line: i + 1, cells: lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/^`|`$/g, "")) });
      else if (rows.length) break;
    }
    const header = rows[0]?.cells ?? [];
    return { header, row: (name) => { const r = rows.slice(2).find((x) => x.cells[0] === name); return r ? { line: r.line, of: (h) => r.cells[header.findIndex((x) => is(x, h))] } : null; } };
  };
  const constants = table("Constants"), events = table("Scheduled events");
  return { constant: constants, event: events, secret: (name, env) => { const r = constants.row(name); return !!r && (/^(yes|y|true|x)$/i.test(r.of("Secret") ?? "") || is(r.of(env), "set")); } };
}
/** Which lines of the register no longer say what the Portal has, and what each should say. Never a value that may be secret. */
function registerLines(reg, env, raw) {
  const here = raw.filter((c) => c.kind !== "setting"), out = [];
  if (!here.length) return ["The environment register has no place for custom runtime settings, so nothing in it changes."];
  if (!reg) return [`This project has no environment register (${REGISTER}), so there is none to update.`];
  for (const c of here) {
    const table = reg[c.kind], row = table.row(c.name), model = row?.of("Model default") ?? null, event = c.kind === "event", secret = !event && reg.secret(c.name, env);
    const cell = event ? (c.value === "Enabled" ? "on" : "off") : c.value === "" ? "blank" : c.secret || secret ? "set" : sameCell(c.value.trim(), cellMeans(model)) ? "default" : /[|\r\n]/.test(c.value) ? null : c.value;
    if (!table.header.some((h) => is(h, env))) { out.push(`it has no column ${env} for ${c.name}`); continue; }
    if (!row) { out.push(`${c.name} has no line; add one with ${cell === null ? "its value" : `\`${cell}\``} under ${env}`); continue; }
    const old = row.of(env) ?? "", word = cellMeans(old) === "" || /^(set|default)$/i.test(old), means = cellMeans(is(old, "default") ? model : old);
    if (event ? is(old, "on") === (cell === "on") : is(old, "set") ? c.value !== "" : sameCell(means, c.value.trim()) && (!secret || c.value === "")) continue;
    out.push(`line ${row.line}, ${c.name} under ${env}: ${!event && !word && mayBeSecret(c.name, old, secret || c.hidden, c.type) ? "it holds a value that may be a secret" : `it says \`${old}\``}; make it ${cell === null ? "the new value (it has a | or a line break in it, which the table can't hold as it is)" : `\`${cell}\``}`);
  }
  return out.length ? [`The environment register (${REGISTER}) no longer matches:`, ...out.map((l) => `- ${l}`)] : [`The environment register (${REGISTER}) already says this.`];
}

// ---- start, stop, restart ----
// Two of Mendix's services say how an app is, and the list of environments can be behind. The environment itself decides; both are told.
const prepareSwitch = (what) => async (t, v, env, production) => {
  await notFree(t, "it goes to sleep and wakes up by itself.");
  const s = await t.part("status", {}), state = String(s.Status).toLowerCase(), listed = String(env.state).toLowerCase();
  if (state !== (what === "start" ? "stopped" : "running") || !["running", "stopped"].includes(listed)) no(`${env.name} is "${["running", "stopped"].includes(listed) ? s.Status : env.state}" now, so it can't be ${what === "stop" ? "stopped" : `${what}ed`}.`);
  const runs = state === "running" ? s.ModelVersion ?? null : null, given = what === "stop" ? null : realData(t, env);
  return { production, state, runs, build: env.package?.modelVersion ?? null, given, ...(what === "stop" ? { waiting: [], custom: [] } : await waitingSettings(t, env)),
    yes: given ? REAL : null };
};
export const prepareStart = prepareSwitch("start"), prepareStop = prepareSwitch("stop"), prepareRestart = prepareSwitch("restart");
const copied = (f) => (f.runs && f.build && !is(f.runs, f.build) ? [`Build ${f.build} was copied there but isn't running yet (${f.runs} is). This makes it live`] : []);
export const startSays = (v, f, name = v.env) => [
  `Start the app in ${name}, on the build that is there (${f.build ?? "unknown"})`,
  ...(f.given ? [`${realSays(name, f)}. Starting it starts them too`] : ["Its scheduled jobs start too"]),
  "Starting changes the database to fit the build",
  ...settingsSay(f),
];
export const stopSays = (v, f, name = v.env) => [`Stop the app in ${name} (it runs ${f.runs ?? f.build ?? "an unknown build"})`, "It is offline until it is started again: people working in it are signed out, and its scheduled jobs don't run", "Nothing in its data changes"];
export const restartSays = (v, f, name = v.env) => [`Stop and start the app in ${name}`, "It is offline for a few minutes, and people working in it are signed out", ...(f.given ? [`${realSays(name, f)}. The restart starts them again`] : []), ...copied(f), "Starting changes the database to fit the build", ...settingsSay(f)];
const look = async (t) => { const [e, s] = [await t.env(), await t.part("status", {})]; return { v4: e.state, up: is(s.Status, "Running"), down: is(s.Status, "Stopped"), build: s.ModelVersion, url: e.url, status: s }; };
const seenNow = async (t, name) => {
  try { const x = await look(t); return `${name} itself says "${x.status.Status}", and the list of environments says "${x.v4}".${x.down ? ` To start it: plan app-start --env "${name}".` : ""}`; } catch { return `${name} couldn't be looked at: look before doing anything else.`; }
};
async function fromLog(t, began) {
  try { const l = await t.log(began); return l.length ? `From the log:\n${l.map((x) => `  ${x}`).join("\n")}` : "The log shows no error lines for this start (yet)."; } catch (x) { return `The log couldn't be read, so whether it shows errors isn't known: ${x.message}.`; }
}
const runSwitch = (what) => async (t, v, env, f) => {
  const name = env.name, sw = appSwitch(t); let at = "stopping", began = null;
  try {
    if (what !== "start") {
      await sw.stop();   // the environment itself said it stopped
      at = "stopped";
      if (what === "stop") await t.step("See that it is stopped", () => until(t, 5, "Seeing that it is stopped", async () => { const x = await look(t); return x.down && is(x.v4, "stopped") ? true : undefined; }));
      if (what === "stop") return end(true, `${name} is stopped.${lostNote(sw.lost)} To start it: plan app-start --env "${name}".`);
    }
    at = "starting"; began = Date.now();
    await sw.start();
    const x = await t.step("Check", () => until(t, sw.lost ? 20 : 5, "The check", async () => { const s = await look(t); return s.up && is(s.v4, "running") && (!f.build || !s.build || is(s.build, f.build)) ? s : undefined; }));
    return end(true, `${name} is running ${x.build ?? "again"}${x.url ? `: ${x.url}` : ""}.`);
  } catch (e) {
    const log = began ? await fromLog(t, began) : null;
    const out = [`${e.message}.${lostNote(sw.lost)}`, at === "stopped" ? "The app did stop, but Mendix's list doesn't show it yet. Nothing was sent twice." : at === "stopping" ? `The app wasn't seen to stop${what === "restart" ? ", so starting it wasn't tried" : ""}. Nothing was sent twice.` : what === "restart" ? "It was stopped, and starting it was tried once." : "Starting it was tried once.",
      ...(log && !log.startsWith("From the log") ? [log] : []), await seenNow(t, name)];
    return { ...end(false, ...out, log?.startsWith("From the log") && log), record: end(false, ...out).line };   // the log lines are shown, not kept
  }
};
export const runStart = runSwitch("start"), runStop = runSwitch("stop"), runRestart = runSwitch("restart");

// ---- scale ----
const sizeOf = (s) => (Number.isInteger(s?.Instances) && Number.isInteger(s?.MemoryPerInstance) ? { instances: s.Instances, memory: s.MemoryPerInstance, total: Number.isInteger(s.TotalMemory) ? s.TotalMemory : null } : null);
const sized = (s) => `${count(s.instances, "instance")} of ${s.memory} MB`;
export async function prepareScale(t, v, env, production) {
  await notFree(t, "only a licensed one can be scaled.");
  // Mendix restarts the app to scale it, so one that was stopped on purpose might come up; the environment itself decides, as for a start
  const s = await t.part("status", {}), now = sizeOf(s), known = /^(running|stopped)$/i.test(env.state);
  if (!known || !is(s.Status, "Running")) no(`${env.name} is "${known ? s.Status : env.state}" now. It is scaled only while it runs, since Mendix restarts it for that.`);
  if (!now && !(v.instances && v.memory)) no("Mendix doesn't show how it is scaled now, so give both --instances and --memory (MB per instance).");
  const next = { instances: Number(v.instances ?? now.instances), memory: Number(v.memory ?? now.memory) };
  if (next.memory < 1024 || next.memory > 32768) no("the memory per instance is 1024 to 32768 MB.");
  if (now?.total && next.instances * next.memory > now.total) no(`that is ${next.instances * next.memory} MB in all, and the plan has ${now.total}.`);
  if (now && now.instances === next.instances && now.memory === next.memory) no(`${env.name} already has ${sized(now)}.`);
  const given = realData(t, env);
  return { given, yes: given ? REAL : null, args: { instances: String(next.instances), memory: String(next.memory) }, production, now, next, runs: s.ModelVersion ?? null, build: env.package?.modelVersion ?? null, ...(await waitingSettings(t, env)) };
}
export const scaleSays = (v, f, name = v.env) => [
  `Scale ${name} to ${sized(f.next)} (${f.next.instances * f.next.memory} MB in all)`,
  f.now ? `Now: ${sized(f.now)}` : "How it is scaled now isn't shown to a token: look in the Portal first (Environments, Details, General), so it can be put back",
  "Mendix restarts the app for this: it is offline for a moment, and people working in it may be signed out",
  ...(f.given ? [`${realSays(name, f)}. The restart starts them again`] : []),
  ...(f.next.instances > 1 && !(f.now?.instances > 1) ? ["With more than one instance, anything the app keeps in memory isn't shared between them"] : []),
  ...copied(f), ...settingsSay(f),
];
export async function runScale(t, v, env, f) {
  const name = env.name; let lost = null, answer = null, last = null; const began = Date.now();
  try { await t.step("Scale", async () => { try { answer = sizeOf(await t.part("scale-write", v)); } catch (e) { if (!unsure(e)) throw e; lost = e.message; } }); }
  catch (e) { return end(false, `${e.message}.`, `Mendix refused it, so nothing was changed. ${await seenNow(t, name)}`); }
  const right = (s) => s && s.instances === f.next.instances && s.memory === f.next.memory;
  try {
    let quiet = 0;   // the restart may come a moment after the answer
    await t.step("Check", () => until(t, 20, "The check", async () => {
      last = null; const x = await look(t); last = sizeOf(x.status);
      quiet = x.up && is(x.v4, "running") && (!last || right(last)) ? quiet + 1 : 0;
      return quiet >= 3 ? true : undefined;
    }));
  } catch (e) {
    const log = await fromLog(t, began), out = [`${e.message}.${lostNote(lost)}`, last ? `Mendix shows ${sized(last)}.` : "How it is scaled now isn't known.", "Nothing was sent twice.", await seenNow(t, name)];
    return { ...end(false, ...out, log), record: end(false, ...out).line };
  }
  const back = f.now ? ` Before it was ${sized(f.now)}.` : "";
  if (last) return end(true, `${name} has ${sized(last)} and is running.${back}${lostNote(lost)}`);
  if (right(answer)) return end(false, `${name} is running, and Mendix answered that it has ${sized(answer)}. A token can't look that up afterwards, so see it in the Portal (Environments, Details, General).`);
  return end(false, `${name} is running, but how it is scaled now isn't shown to a token${answer ? `; Mendix answered ${sized(answer)}` : ""}.${lostNote(lost)} Look in the Portal (Environments, Details, General) before trying again.`);
}

// ---- tags ----
// a list of texts, or of { Tag }, or one { Tag }: Mendix's docs show the last, a real environment gives a list
export const noContent = (e) => !!e.odd && e.status === 204;
async function tagsOf(t, env) {
  let j;
  // 204 is "no content", which a sign-in or error page never is; any other empty answer can't be told from one, so it stays an error
  try { j = await t.read("tags", {}, env.name); } catch (e) { if (noContent(e)) return []; throw e; }
  if (j && !Array.isArray(j) && Object.keys(j).join() === "Tag" && j.Tag === null) return [];   // the documented answer, with no tag in it
  const l = (Array.isArray(j) ? j : Array.isArray(j?.Tags) ? j.Tags : j && "Tag" in j ? [j] : Object.keys(j ?? { x: 1 }).length ? [null] : []).map((x) => (typeof x === "string" ? x : x?.Tag));
  if (l.some((x) => typeof x !== "string")) throw final("Mendix's list of tags has a shape this doesn't know, so it can't be told which tags are there");
  return [...new Set(l.filter(Boolean))].sort();
}
const tagList = (l) => (l.length ? l.map((x) => `"${bare(x)}"`).join(", ") : "none");
const prepareTag = (add) => async (t, v, env, production) => {
  await notFree(t, "it has no tags.");
  const tags = await tagsOf(t, env);
  if (add) { if (tags.includes(v.tag)) no(`${env.name} already has that tag.`); wording(t, "the tag", v.tag); if (bare(v.tag) !== v.tag) no("that tag looks as if it holds a secret, and everyone in the Portal can read tags."); }
  else if (!tags.includes(v.tag)) no(`${env.name} has no tag "${bare(v.tag)}". It has: ${tagList(tags)}.`);
  return { production, tags };
};
export const prepareTagSet = prepareTag(true), prepareTagRemove = prepareTag(false);
const TAG_RESTART = "Mendix's docs say a changed tag takes effect only after a restart";
const tagSays = (first, last) => (v, f) => [first(v), `The other tags stay: ${tagList(f.tags.filter((x) => x !== v.tag))}. Mendix's docs don't say whether ${last}, so they are looked at afterwards`, `The app keeps running. ${TAG_RESTART}, and this doesn't restart it`];
export const tagSetSays = tagSays((v) => `Put the tag "${v.tag}" on ${v.env}`, "a new tag replaces the old ones");
export const tagRemoveSays = tagSays((v) => `Take the tag "${bare(v.tag)}" off ${v.env}`, "this takes only the one");
const runTag = (add) => async (t, v, env, f) => {
  const want = (add ? [...f.tags, v.tag] : f.tags.filter((x) => x !== v.tag)).sort(); let lost = null, now = null;
  try { await t.step(add ? "Set the tag" : "Remove the tag", async () => { try { await t.part(add ? "tag-write" : "tag-remove-one", { tag: v.tag }); } catch (e) { if (!unsure(e)) throw e; lost = e.message; } }); }
  catch (e) { return end(false, `${e.message}.`, "Mendix refused it, so nothing was changed."); }
  try {
    await t.step("Check", () => until(t, 2, "The check", async () => { now = await tagsOf(t, env); return now.includes(v.tag) === add ? true : undefined; }));
  } catch (e) { return end(false, `${e.message}.${lostNote(lost)} ${now ? `The tags of ${env.name} are: ${tagList(now)}.` : "The tags couldn't be read again."} It wasn't sent twice.`); }
  const gone = want.filter((x) => !now.includes(x));
  return end(!gone.length, `The tags of ${env.name} are now: ${tagList(now)}.${lostNote(lost)}`, gone.length && `OTHER TAGS ARE GONE: ${tagList(gone)}. Mendix took them away with this. Tell Josh; each can be set again.`, `${TAG_RESTART}; the app wasn't restarted (plan app-restart --env "${env.name}").`);
};
export const runTagSet = runTag(true), runTagRemove = runTag(false);

// ---- webhooks ----
const FOR_ALL = "a webhook holds for the whole app, Production included";
async function webhooksOf(t) {
  const out = []; let cursor;
  for (let i = 0; i < 50; i++) {
    const j = await t.read("webhooks", cursor ? { cursor } : {});
    if (!Array.isArray(j?.webhooks)) throw final("Mendix's list of webhooks has a shape this doesn't know");
    out.push(...j.webhooks);
    const next = j.cursors?.next;
    if (!next || next === cursor || !j.webhooks.length) break;
    cursor = next;
  }
  return [...new Map(out.map((w) => [w.id, w])).values()];
}
const onOff = (w) => (w.isActive === false ? "off" : "on");
const eventsOf = (s) => [...new Set(s.split(","))].sort();
const headersOf = (l) => (l ?? []).map((h) => ({ key: String(h.key), value: text(h.value) })).sort((a, b) => a.key.localeCompare(b.key));
const hasAuth = (l) => headersOf(l).some((h) => is(h.key, "authorization"));
const keys = (l) => (l.length ? l.map((h) => h.key).join(", ") : "none");
// what counts as the same webhook; validationSecret and header values are compared here, in memory, and never shown
const shape = (w) => ({ name: w.name, url: w.url, events: [...(w.eventTypes ?? [])].sort().join(","), active: w.isActive !== false, secret: text(w.validationSecret), headers: JSON.stringify(headersOf(w.headers).map((h) => ({ ...h, key: h.key.toLowerCase() }))) });
const PARTS = { name: "its name", url: "its address", events: "its events", active: "whether it is on", secret: "its validation secret", headers: "its headers" };
// Whether only the Authorization header is off, and isn't shown. Mendix's API is documented to show it (only the Portal's page hides it), so it may be gone
const authUnseen = (want, got) => {
  const rest = (w) => ({ ...w, headers: headersOf(w.headers).filter((h) => !is(h.key, "authorization")) }), seen = headersOf(got.headers).find((h) => is(h.key, "authorization"));
  return hasAuth(want.headers) && (!seen || !seen.value || masked(seen.value)) && !differs(rest(want), rest(got)).length;
};
const AUTH = "Its Authorization header isn't shown afterwards and may be missing; the rest is as asked. The Portal's page hides that header, so Josh checks it where the messages arrive: the next one should be accepted. If it isn't, he sets the header again in the Portal.";
const differs = (want, got) => { const [a, b] = [shape(want), shape(got)]; return Object.keys(PARTS).filter((k) => a[k] !== b[k]); };
function given(t, v) {
  const out = {};
  if (v.name !== undefined) { wording(t, "the webhook's name", v.name); out.name = v.name.trim(); }
  if (v.url && v["url-from"]) no("give the address once: --url or --url-from.");
  if (v.url || v["url-from"]) {
    const url = v["url-from"] ? readFrom("the webhook's address", v["url-from"]).trim() : v.url;
    let u; try { u = new URL(url); } catch { no("the webhook's address isn't a web address."); }
    if (u.protocol !== "https:") no("the webhook's address has to start with https://, since commit messages and names go to it.");
    if (!v["url-from"] && hostOf(url).includes("(hidden)")) no("a webhook's address can be its secret, so one with more than a host in it is only taken from a text file (--url-from \"<file>\").");
    wording(t, "the webhook's address", url, !!v["url-from"]); out.url = url;
  }
  if (v.events) out.eventTypes = eventsOf(v.events);
  if (v.active) out.isActive = v.active === "yes";
  if (v["secret-from"]) {
    out.validationSecret = readFrom("the validation secret", v["secret-from"]).trim();
    if (!/^(whsec_)?[a-zA-Z0-9+/=]{32,100}$/.test(out.validationSecret)) no("the validation secret has to be 32 to 100 letters, digits, +, / or =.");
  }
  if (v["headers-from"]) {
    let j; try { j = JSON.parse(readFrom("the headers", v["headers-from"])); } catch (e) { if (e.refuse) throw e; no("the file with the headers isn't JSON."); }
    if (!j || typeof j !== "object" || Array.isArray(j) || Object.entries(j).some(([k, x]) => !/^[\w-]{1,100}$/.test(k) || typeof x !== "string" || /[\r\n]/.test(x))) no('the file with the headers has to look like {"Header-Name": "value"}.');
    for (const [k, x] of Object.entries(j)) { wording(t, "a header's name", k); wording(t, `the value of the header ${k}`, x, true); }
    out.headers = Object.entries(j).map(([key, value]) => ({ key, value }));
  }
  return out;
}
// a webhook's address can be its secret, on Mendix's own hosts too, so only its host is ever shown
const address = (url) => (url ? hostOf(url) : "(blank)");
export const hideAddresses = (j) => (Array.isArray(j?.webhooks) ? { ...j, webhooks: j.webhooks.map((w) => ({ ...w, url: address(w.url) })) } : j);
const paths = (v) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, /-from$/.test(k) ? path.resolve(x) : x]));
const hidden = (w) => mark("webhook", JSON.stringify([w.url, text(w.validationSecret), headersOf(w.headers)]));
async function findHook(t, which) {
  const all = await webhooksOf(t), hits = all.filter((w) => w.id === which), named = hits.length ? hits : all.filter((w) => is(w.name, which));
  if (named.length !== 1) no(named.length ? "more than one webhook has that name; name it by its id." : `this app has no webhook called ${which}. It has: ${all.map((w) => w.name).join(", ") || "none"}.`);
  return named[0].id;
}
export async function prepareHookNew(t, v0) {
  await notFree(t, "only a licensed one has webhooks.");
  const v = paths(v0), w = { isActive: true, headers: [], ...given(t, v) };
  if (!w.url) no("a webhook needs an address: --url, or --url-from with a file.");
  if ((await webhooksOf(t)).some((x) => is(x.name, w.name))) no(`this app already has a webhook called ${w.name}. Change that one, or use another name.`);
  const facts = { args: v, yes: FOR_ALL, address: address(w.url), events: w.eventTypes, on: onOff(w), headers: keys(w.headers), secret: !!w.validationSecret, print: hidden(w) };
  kept.set(facts, w);
  return facts;
}
export const hookNewSays = (v, f) => [
  `Make the webhook "${v.name}" for the whole app. It is ${f.on}`,
  `Mendix then sends a message to ${f.address} at: ${f.events.join(", ")}`,
  "Such a message can hold commit messages, people's names and email addresses",
  f.secret ? "Its validation secret is the one from the file (hidden)" : "A validation secret is made for it. It isn't shown here; it is in the Portal when you edit the webhook",
  `Its own headers: ${f.headers}${f.headers === "none" ? "" : " (values hidden)"}`,
];
export async function runHookNew(t, v, env, f) {
  const w = { validationSecret: crypto.randomBytes(32).toString("base64"), ...kept.get(f) }; let lost = null, id = null, unseen = false;
  try { await t.step("Make the webhook", async () => { try { id = (await t.part("webhook-new", { body: JSON.stringify(w) }))?.id ?? null; } catch (e) { if (!unsure(e)) throw e; lost = said(e); } }); }
  catch (e) { return end(false, `Mendix refused it: ${said(e)}. No webhook was made.`); }
  let off = null;
  try {
    await t.step("Check", () => until(t, 2, "The check", async () => {
      id ??= (await webhooksOf(t)).find((x) => is(x.name, w.name))?.id ?? null;
      if (!id) return undefined;
      const got = await t.part("webhook", { webhook: id });
      off = differs(w, got); unseen = off.length > 0 && authUnseen(w, got);
      return off.length ? undefined : true;
    }));
    return end(true, `The webhook "${w.name}" is there (${id}) and is ${onOff(w)}.${lostNote(lost)}`);
  } catch { return end(false, unseen ? `The webhook "${w.name}" is there (${id}). ${AUTH}${lostNote(lost)} Don't make another.` : `${id ? `The webhook "${w.name}" is there (${id})` : "It isn't known whether the webhook was made"}${off ? `, but this isn't as asked: ${off.map((k) => PARTS[k]).join(", ")}` : id ? ", but it couldn't be read again" : ""}.${lostNote(lost)} Look at the list before making another.`); }
}
export async function prepareHookChange(t, v0) {
  await notFree(t, "only a licensed one has webhooks.");
  const id = await findHook(t, v0.webhook), v = { ...paths(v0), webhook: id }, now = await t.part("webhook", { webhook: id }), set = given(t, v);
  if (!Object.keys(set).length) no("say what to change: --name, --url or --url-from, --events, --active, --secret-from or --headers-from.");
  // sent back whole, since Mendix asks for all of it; what it doesn't show can't be sent back
  const next = { name: now.name, url: now.url, eventTypes: now.eventTypes, isActive: now.isActive !== false, validationSecret: now.validationSecret, headers: headersOf(now.headers), ...set };
  if (!next.validationSecret || masked(next.validationSecret)) no("Mendix doesn't show this webhook's validation secret, and changing the webhook would replace it. Give it with --secret-from, or change the webhook in the Portal.");
  if (!next.url || masked(next.url) || !next.eventTypes?.length || next.headers.some((h) => !h.value || masked(h.value))) no("Mendix doesn't show all of this webhook, and changing it would lose the rest. Give the headers with --headers-from, or change the webhook in the Portal.");
  if (set.name && (await webhooksOf(t)).some((x) => x.id !== id && is(x.name, set.name))) no(`this app already has another webhook called ${set.name}.`);
  const off = differs(next, now);
  if (!off.length) no("the webhook already is that way, so there is nothing to change.");
  const lines = { name: `Name: "${now.name}" -> "${next.name}"`, url: `Address: ${address(now.url)} -> ${address(next.url)}${address(now.url) === address(next.url) ? " (another one)" : ""}`,
    events: `Sent at: ${[...now.eventTypes ?? []].sort().join(", ") || "nothing"} -> ${next.eventTypes.join(", ")}`, active: `It is ${onOff(now)} -> ${onOff(next)}`, secret: "Validation secret: (hidden) -> (hidden), another one. What receives the messages needs the new one too",
    headers: `Its own headers: ${keys(headersOf(now.headers))} -> ${keys(headersOf(next.headers))} (values hidden)` };
  const facts = { args: v, yes: FOR_ALL, name: now.name, lines: off.map((k) => lines[k]), stays: Object.keys(PARTS).filter((k) => !off.includes(k)).map((k) => PARTS[k]),
    auth: hasAuth(next.headers) ? "kept" : hasAuth(now.headers) ? "goes" : "unseen", prints: [hidden(now), hidden(next)] };
  kept.set(facts, next);
  return facts;
}
export const hookChangeSays = (v, f) => [
  `Change the webhook "${f.name}" (${v.webhook})`, ...f.lines,
  ...(f.stays.length ? [`The rest stays: ${f.stays.join(", ")}. It is read again afterwards`] : []),
  ...(f.auth === "kept" ? [] : f.auth === "goes" ? ["It loses its Authorization header, since the new headers have none. What receives the messages may then refuse them"] : ["Mendix shows no Authorization header for it, and says the Portal hides one. If it has one, this may lose it, and looking afterwards can't show that: check first, and give it with --headers-from"]),
];
export async function runHookChange(t, v, env, f) {
  const next = kept.get(f), id = v.webhook; let lost = null, off = null, unseen = false;
  try { await t.step("Change the webhook", async () => { try { await t.part("webhook-write", { webhook: id, body: JSON.stringify(next) }); } catch (e) { if (!unsure(e)) throw e; lost = said(e); } }); }
  catch (e) { return end(false, `Mendix refused it: ${said(e)}. The webhook wasn't changed.`); }
  try {
    await t.step("Check", () => until(t, 2, "The check", async () => {
      const got = await t.part("webhook", { webhook: id });
      off = differs(next, got); unseen = off.length > 0 && authUnseen(next, got);
      return off.length ? undefined : true; }));
    return end(true, `The webhook "${next.name}" is changed, and the rest of it is as it was.${lostNote(lost)}`);
  } catch { return end(false, `${unseen ? AUTH.slice(0, -1) : off ? `This isn't as it should be: ${off.map((k) => PARTS[k]).join(", ")}` : "The webhook couldn't be read again"}.${lostNote(lost)}${unseen && lost ? " So the old Authorization header may still be in place." : ""} It wasn't sent twice.`); }
}
export async function prepareHookDelete(t, v) {
  const id = await findHook(t, v.webhook), w = (await webhooksOf(t)).find((x) => x.id === id);
  return { args: { webhook: id }, yes: `it deletes a webhook, which can't be brought back, and ${FOR_ALL}`, name: w.name, address: address(w.url), print: mark("webhook", w.url), events: [...w.eventTypes ?? []].sort(), on: onOff(w) };
}
export const hookDeleteSays = (v, f) => [`Delete the webhook "${f.name}" (${v.webhook}), which is ${f.on}`, `${f.address} no longer hears about: ${f.events.join(", ") || "nothing"}`, "It can't be brought back: its address, validation secret and headers go with it. To only pause it, turn it off instead (webhook-change --active no)"];
export async function runHookDelete(t, v, env, f) {
  let lost = null;
  try { await t.step("Delete the webhook", async () => { try { await t.part("webhook-remove", { webhook: v.webhook }); } catch (e) { if (!unsure(e)) throw e; lost = said(e); } }); }
  catch (e) { return end(false, `Mendix refused it: ${said(e)}. The webhook wasn't deleted.`); }
  try { await t.step("Check", () => until(t, 2, "Deleting", async () => ((await webhooksOf(t)).some((x) => x.id === v.webhook) ? undefined : true))); return end(true, `The webhook "${f.name}" is gone from the list.${lostNote(lost)}`); }
  catch (e) { return end(false, `${e.message}.${lostNote(lost)} It wasn't seen to be gone, and it wasn't sent twice: look at the list.`); }
}
