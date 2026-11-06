// The mirror's port in a shell command (SPB-151). `npm run port -- <Page> --apply …` writes a page into the live
// model from a Node script, over its own connection, so the hooks keyed on the mendix tools never see it. The write
// hooks call portWrites() to treat every such command as the page write it is.
//
// The command is read the way the shell reads it (shell-read.mjs, the git guard's scanner, and guard-exec.mjs's
// word reader): statements joined by ; && || | and newlines, line continuations (bash \ and PowerShell `), comments,
// and here-documents. A here-document body counts only when it is fed to a shell (`bash <<EOF`); text written to a
// file (`cat > notes.md <<EOF`) never does. Shells inside the command are read too: bash/sh -c, powershell/pwsh
// -Command / -EncodedCommand, cmd /c, $( ) and backticks.
//
// A port is: npm / pnpm / yarn running the script `port` (`npm run port`, `npm run-script port`, `pnpm port`,
// `yarn port`, with their own options before it), or node / tsx / npx / bun running a `port.mjs`. Any other program
// naming port.mjs (`code scripts/port.mjs --apply`) is not a run. A run without --apply writes nothing.
//
// portWrites(toolName, input) → [{ page, mcpPort }] in command order: page is the page argument as typed (null when
// none), mcpPort the port it was pointed at (--port, MIRROR_MCP_PORT set on that statement or earlier in the command,
// or in the environment), else null. [] when the command runs no applying port.
import { OPEN, CLOSE, JOIN, BODY, XBODY, splitStatements, subCommands } from "./shell-read.mjs";
import { tokenize } from "./guard-exec.mjs";

const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);
const PWSH = new Set(["powershell", "pwsh"]);
const RUNNERS = new Set(["npm", "pnpm", "yarn"]);
const NODE_RUNNERS = new Set(["node", "tsx", "npx", "pnpx", "bun", "bunx"]);
const PREFIX = new Set(["&", ".", "env", "command", "exec", "time", "nohup", "call"]);
// The port's own options that take a value, and the package managers' options before the script name that do.
const PORT_VALUED = new Set(["--tsx", "--fresh", "--donor", "--rename", "--mode", "--out", "--instance", "--port", "--frozen-ok"]);
const RUNNER_VALUED = new Set(["--prefix", "-C", "--dir", "--workspace", "-w", "--filter", "-F", "--cwd", "--loglevel"]);

const base = (w) => w.replace(/\\/g, "/").split("/").pop().toLowerCase().replace(/\.(cmd|ps1|exe|bat)$/, "");

// The port's page and --port in the words after the script.
function portArgs(args) {
  if (!args.includes("--apply")) return null;
  let page = null, port = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") continue;
    if (PORT_VALUED.has(a)) {
      if (a === "--port") port = Number(args[i + 1]) || null;
      i++;
      continue;
    }
    if (a.startsWith("-")) continue;
    if (page === null) page = a;
  }
  return { page, port };
}

// One statement's words → the applying port it runs, or null. Nested shells are walked by the caller.
function portOf(words) {
  const head = base(words[0] || "");
  if (RUNNERS.has(head)) {
    let i = 1;
    while (i < words.length && words[i].startsWith("-")) i += RUNNER_VALUED.has(words[i]) ? 2 : 1;
    let script = words[i];
    if (script === "run" || script === "run-script" || script === "rum" || script === "urn") script = words[++i];
    else if (head === "npm") return null; // npm runs a script only through run
    if (script !== "port") return null;
    return portArgs(words.slice(i + 1));
  }
  if (NODE_RUNNERS.has(head)) {
    const k = words.findIndex((w, j) => j > 0 && base(w) === "port.mjs");
    return k < 0 ? null : portArgs(words.slice(k + 1));
  }
  return null;
}

function walk(text, ps, ctx, depth, out) {
  if (depth > 8) return;
  if (!ps) text = text.replace(/\r/g, "");
  let prev = null;
  const body = [];
  const flush = () => {
    if (!body.length) return;
    const t = body.join("\n");
    body.length = 0;
    if (prev && SHELLS.has(prev)) walk(t, false, ctx, depth + 1, out);
    else if (prev && PWSH.has(prev)) walk(t, true, ctx, depth + 1, out);
  };
  for (const raw of splitStatements(text, ps)) {
    if (raw.startsWith(BODY) || raw.startsWith(XBODY)) { body.push(raw.slice(BODY.length)); continue; }
    flush();
    if (raw === OPEN || raw === CLOSE || raw.startsWith(JOIN)) continue;
    const s = raw.replace(/^[\s(]+|[\s)]+$/g, "");
    for (const inner of subCommands(s, ps)) walk(inner, ps, ctx, depth + 1, out);
    prev = statement(s, ps, ctx, depth, out);
  }
  flush();
}

function statement(s, ps, ctx, depth, out) {
  // PowerShell `$env:MIRROR_MCP_PORT = 7790` and bash `export MIRROR_MCP_PORT=7790` hold for the statements after them.
  const set = s.match(/^\s*(?:\$env:|export\s+|set\s+)MIRROR_MCP_PORT\s*=\s*["']?(\d+)/i);
  if (set) { ctx.envPort = Number(set[1]); return null; }
  let words;
  try { words = tokenize(s, ps).words.map((w) => w.v); } catch { return null; }
  let inlinePort = null;
  let i = 0;
  for (; i < words.length; i++) {
    const assign = words[i].match(/^([A-Za-z_]\w*)=(.*)$/);
    if (assign && !ps) { if (assign[1].toUpperCase() === "MIRROR_MCP_PORT") inlinePort = Number(assign[2]) || null; continue; }
    if (PREFIX.has(words[i].toLowerCase())) continue;
    break;
  }
  words = words.slice(i);
  if (!words.length) return null;
  const head = base(words[0]);
  const args = words.slice(1);
  if (SHELLS.has(head)) {
    const k = args.findIndex((a) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(a));
    if (k >= 0) {
      let j = k + 1;
      if (args[j] === "--") j++;
      if (args[j] != null) walk(args[j], false, ctx, depth + 1, out);
    }
    return head;
  }
  if (PWSH.has(head)) {
    const k = args.findIndex((a) => /^-(c|co|com|comm|comma|comman|command)$/i.test(a));
    const e = args.findIndex((a) => /^-(e|ec|en|enc|enco|encod|encode|encoded|encodedc\w*)$/i.test(a));
    if (k >= 0) walk(args.slice(k + 1).join(" "), true, ctx, depth + 1, out);
    else if (e >= 0 && args[e + 1]) {
      let decoded = "";
      try { decoded = Buffer.from(args[e + 1], "base64").toString("utf16le"); } catch {}
      walk(decoded, true, ctx, depth + 1, out);
    } else if (!args.some((a) => /^-(f|fi|fil|file)$/i.test(a))) {
      const rest = args.filter((a) => !a.startsWith("-"));
      if (rest.length) walk(rest.join(" "), true, ctx, depth + 1, out);
    }
    return head;
  }
  if (head === "cmd") {
    const k = args.findIndex((a) => /^\/[ckCK]/.test(a));
    if (k >= 0) {
      const glued = args[k].replace(/^\/[ckCK]/, "");
      walk([glued, ...args.slice(k + 1)].filter(Boolean).join(" "), true, ctx, depth + 1, out);
    }
    return head;
  }
  const p = portOf(words);
  if (p) out.push({ page: p.page, mcpPort: p.port ?? inlinePort ?? ctx.envPort ?? (Number(process.env.MIRROR_MCP_PORT) || null) });
  return head;
}

export function portWrites(toolName, input) {
  const tool = String(toolName || "");
  if (tool !== "Bash" && tool !== "PowerShell") return [];
  const out = [];
  try {
    walk(String((input && input.command) || ""), tool === "PowerShell", { envPort: null }, 0, out);
  } catch {
    return [];
  }
  return out;
}
