// The mirror's port in a shell command (SPB-151). `npm run port -- <Page> --apply …` writes a page into the live
// model from a Node script, over its own connection, so the hooks keyed on the mendix tools never see it. The write
// hooks call portWrites() to treat every such command as the page write it is, and portRefusal() for the forms the
// suite can't hold the error gate for.
//
// The command is read the way the shell reads it (shell-read.mjs, the git guard's scanner, and guard-exec.mjs's
// word reader): statements joined by ; && || | & and newlines, line continuations (bash \ and PowerShell `),
// comments, and here-documents. A here-document body counts only when it is fed to a shell (`bash <<EOF`,
// `cat <<EOF | bash`); text written to a file never does. Commands inside the command are read too: bash/sh -c,
// powershell/pwsh -Command / -EncodedCommand, cmd /c, eval / Invoke-Expression, text piped into a shell
// (`printf '…' | sh`), $( ) and backticks, xargs, Start-Process / start, npm exec / pnpm exec / dlx, and the
// prefixes and keywords guard-exec.mjs skips (sudo, timeout 300, env, if/then/do/while, …).
//
// A port is: npm / pnpm / yarn running the script `port` (`npm run port`, `npm run-script port`, `pnpm port`,
// `yarn port`, with their own options before it), or node / tsx / npx / bun running a `port.mjs`. Any other program
// naming port.mjs (`code scripts/port.mjs --apply`) is not a run. A run without --apply writes nothing.
//
// portWrites(toolName, input) → [{ page, mcpPort, dynamic, background, workspace, checkout }] in command order:
//   page        the page argument as typed, or null (none given, or dynamic)
//   dynamic     the page comes from a variable, a loop or xargs, so the command doesn't say which page it is
//   background  the port runs in the background (`&`, Start-Job, Start-Process without -Wait, start, the tool's
//               run_in_background), so it may still be writing after the call returns
//   mcpPort / workspace / checkout   MIRROR_MCP_PORT / MIRROR_WORKSPACE / MIRROR_CHECKOUT as the port sees them: set
//               on its own statement, earlier in the command at the same level (not inside a subshell), or in the
//               environment; mcpPort also from --port. null when not set.
// [] when the command runs no applying port.
import { OPEN, CLOSE, JOIN, BODY, XBODY, splitStatements, subCommands } from "./shell-read.mjs";
import { tokenize } from "./guard-exec.mjs";

const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);
const PWSH = new Set(["powershell", "pwsh"]);
const EVALS = new Set(["eval", "iex", "invoke-expression"]);
const RUNNERS = new Set(["npm", "pnpm", "yarn"]);
const NODE_RUNNERS = new Set(["node", "tsx", "npx", "pnpx", "bun", "bunx"]);
// guard-exec.mjs's PREFIXES (the words a command can stand behind) and the loop / branch keywords.
const PREFIXES = new Set(["&", ".", "sudo", "env", "time", "exec", "nohup", "command", "builtin", "nice", "timeout", "winpty", "stdbuf", "doas",
  "setsid", "then", "do", "else", "elif", "if", "while", "until", "!", "{", "}", "call"]);
const PREFIX_VALUED = { nice: ["-n"], sudo: ["-u", "-g", "-C", "-h", "-p", "-U", "-r", "-t"], doas: ["-u", "-C"], timeout: ["-s", "-k"], stdbuf: ["-i", "-o", "-e"] };
const BACKGROUND_BLOCKS = new Set(["start-job", "start-threadjob", "sajb"]);
const PORT_VALUED = new Set(["--tsx", "--fresh", "--donor", "--rename", "--mode", "--out", "--instance", "--port", "--frozen-ok"]);
const RUNNER_VALUED = new Set(["--prefix", "-C", "--dir", "--workspace", "-w", "--filter", "-F", "--cwd", "--loglevel", "-c", "--call", "-p", "--package"]);
const XARGS_VALUED = new Set(["-I", "-n", "-P", "-L", "-d", "-E", "-s", "-a", "--max-args", "--max-procs", "--delimiter", "--arg-file", "--replace", "--max-lines", "--eof"]);
const ENV_NAMES = { MIRROR_MCP_PORT: "mcpPort", MIRROR_WORKSPACE: "workspace", MIRROR_CHECKOUT: "checkout" };

const base = (w) => String(w).replace(/\\/g, "/").split("/").pop().toLowerCase().replace(/\.(cmd|ps1|exe|bat)$/, "");
const isDyn = (w) => w.dyn || /\u0001/.test(w.v);

// The port's page and --port in the words after the script.
function portArgs(args) {
  if (!args.some((a) => a.v === "--apply")) return null;
  let page = null, port = null, dynamic = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.v === "--") continue;
    if (PORT_VALUED.has(a.v)) {
      if (a.v === "--port") port = Number(args[i + 1] && args[i + 1].v) || null;
      i++;
      continue;
    }
    if (a.v.startsWith("-")) continue;
    if (page === null && !dynamic) {
      if (isDyn(a)) dynamic = true;
      else page = a.v;
    }
  }
  return { page, port, dynamic };
}

function walk(text, ps, ctx, depth, out) {
  if (depth > 10) return;
  if (!ps) text = text.replace(/\r/g, "");
  let prev = null;
  let piped = null; // the text the previous statement wrote to a pipe, when it is literal
  let lastText = null;
  let bodyOwner = null;
  const body = [];
  const blocks = []; // { background } per open { } block
  const flush = () => {
    if (!body.length) return;
    const t = body.join("\n");
    body.length = 0;
    if (bodyOwner && SHELLS.has(bodyOwner)) walk(t, false, ctx, depth + 1, out);
    else if (bodyOwner && PWSH.has(bodyOwner)) walk(t, true, ctx, depth + 1, out);
    else lastText = t; // `cat <<EOF | bash`: the body is what cat writes to the pipe
  };
  let fromHere = out.length; // ports pushed by the latest statement
  const inBackground = () => blocks.some((b) => b.background);
  for (const raw of splitStatements(text, ps)) {
    if (raw.startsWith(BODY) || raw.startsWith(XBODY)) { body.push(raw.slice(BODY.length)); continue; }
    flush();
    if (raw === OPEN) { blocks.push({ background: BACKGROUND_BLOCKS.has(prev || "") }); continue; }
    if (raw === CLOSE) { blocks.pop(); continue; }
    if (raw.startsWith(JOIN)) {
      const sep = raw.slice(JOIN.length);
      if (sep === "&") for (let k = fromHere; k < out.length; k++) out[k].background = true;
      piped = sep === "|" ? lastText : null;
      continue;
    }
    // A ( … ) subshell: what it sets doesn't reach the statements after it.
    const lead = (raw.match(/^\s*(\(+)/) || ["", ""])[1].length;
    const trail = (raw.match(/(\)+)\s*$/) || ["", ""])[1].length;
    for (let k = 0; k < lead; k++) ctx.scopes.push({ ...ctx.env });
    const s = raw.replace(/^[\s(]+|[\s)]+$/g, "");
    for (const inner of subCommands(s, ps)) walk(inner, ps, { ...ctx, env: { ...ctx.env }, scopes: [] }, depth + 1, out);
    fromHere = out.length;
    lastText = null;
    prev = statement(s, ps, ctx, depth, out, { piped, background: inBackground(), setText: (t) => { lastText = t; } });
    bodyOwner = prev;
    piped = null;
    for (let k = 0; k < trail && ctx.scopes.length; k++) ctx.env = ctx.scopes.pop();
  }
  flush();
}

// One statement. Returns the name of the command it runs (for a here-document or a pipe that follows).
function statement(s, ps, ctx, depth, out, opts) {
  // PowerShell `$env:X = v`, bash `export X=v`, cmd `set X=v` hold for the statements after them.
  const set = s.match(ps ? /^\s*(?:\$env:|set\s+)(MIRROR_[A-Z_]+)\s*=\s*["']?([^"'\s;]+)/i : /^\s*export\s+(MIRROR_[A-Z_]+)=["']?([^"'\s;]+)/);
  if (set) {
    const key = ENV_NAMES[set[1].toUpperCase()];
    if (key) ctx.env[key] = set[2];
    return null;
  }
  let words;
  try { words = tokenize(s, ps).words; } catch { return null; }
  return command(words, ps, ctx, depth, out, opts, {});
}

function command(words, ps, ctx, depth, out, opts, local) {
  const env = { ...local };
  let i = 0;
  while (i < words.length) {
    const v = words[i].v.toLowerCase();
    const assign = words[i].v.match(/^([A-Za-z_]\w*)=(.*)$/);
    if (assign && !ps) {
      const key = ENV_NAMES[assign[1].toUpperCase()];
      if (key) env[key] = assign[2];
      i++;
      continue;
    }
    if (PREFIXES.has(v)) {
      i++;
      if (v === "env") while (i < words.length && (/^[A-Za-z_]\w*=/.test(words[i].v) || words[i].v.startsWith("-"))) {
        const a = words[i].v.match(/^([A-Za-z_]\w*)=(.*)$/);
        if (a && ENV_NAMES[a[1].toUpperCase()]) env[ENV_NAMES[a[1].toUpperCase()]] = a[2];
        i++;
      }
      const valued = PREFIX_VALUED[v] || [];
      if (["sudo", "doas", "nice", "timeout", "stdbuf", "exec", "command", "nohup", "time", "setsid"].includes(v))
        while (i < words.length && words[i].v.startsWith("-")) i += valued.includes(words[i].v) ? 2 : 1;
      if (v === "timeout") while (i < words.length && /^\d/.test(words[i].v)) i++;
      if (v === "nohup" || v === "setsid") opts = { ...opts, background: opts.background || v === "setsid" };
      continue;
    }
    break;
  }
  words = words.slice(i);
  if (!words.length) return null;
  const head = base(words[0].v);
  const args = words.slice(1);
  const vals = args.map((a) => a.v);
  const sub = (text, asPs) => walk(text, asPs, ctx, depth + 1, out);

  if (["echo", "printf", "write-output", "write", "echo.exe"].includes(head)) {
    const shown = vals.filter((a, k) => !(head === "echo" && !ps && k === 0 && /^-[neE]+$/.test(a)));
    opts.setText(head === "printf" && shown[0] ? shown[0].replace(/\\n/g, "\n") : shown.join(" "));
    return head;
  }
  if (head === "cat" && !args.length) return head; // `cat <<EOF | …`: the body is flushed as its text
  if (SHELLS.has(head)) {
    const k = vals.findIndex((a) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(a));
    if (k >= 0) {
      let j = k + 1;
      if (vals[j] === "--") j++;
      if (vals[j] != null) sub(vals[j], false);
    } else if (opts.piped != null) sub(opts.piped, false);
    return head;
  }
  if (PWSH.has(head)) {
    const k = vals.findIndex((a) => /^-(c|co|com|comm|comma|comman|command)$/i.test(a));
    const e = vals.findIndex((a) => /^-(e|ec|en|enc|enco|encod|encode|encoded|encodedc\w*)$/i.test(a));
    if (k >= 0) sub(vals.slice(k + 1).join(" "), true);
    else if (e >= 0 && vals[e + 1]) {
      let decoded = "";
      try { decoded = Buffer.from(vals[e + 1], "base64").toString("utf16le"); } catch {}
      sub(decoded, true);
    } else if (!vals.some((a) => /^-(f|fi|fil|file)$/i.test(a))) {
      const rest = vals.filter((a) => !a.startsWith("-"));
      if (rest.length) sub(rest.join(" "), true);
      else if (opts.piped != null) sub(opts.piped, true);
    }
    return head;
  }
  if (head === "cmd") {
    const k = vals.findIndex((a) => /^\/[ckCK]/.test(a));
    if (k >= 0) sub([vals[k].replace(/^\/[ckCK]/, ""), ...vals.slice(k + 1)].filter(Boolean).join(" "), true);
    return head;
  }
  if (EVALS.has(head)) { sub(vals.join(" "), ps); return head; }
  if (head === "xargs") {
    let j = 0;
    while (j < args.length && args[j].v.startsWith("-")) j += XARGS_VALUED.has(args[j].v) ? 2 : 1;
    command(args.slice(j), ps, ctx, depth + 1, out, { ...opts, piped: null, xargs: true }, env);
    return head;
  }
  if (head === "start-process" || head === "saps" || head === "start") {
    // Start-Process <file> [-ArgumentList a,b] [-Wait]; cmd's start ["title"] [/flags] <command>
    let file = null, list = [];
    let wait = false;
    for (let j = 0; j < args.length; j++) {
      const a = args[j];
      if (/^-wait$/i.test(a.v) || /^\/wait$/i.test(a.v)) { wait = true; continue; }
      if (/^-(filepath|f)$/i.test(a.v)) { file = args[++j]; continue; }
      if (/^-(argumentlist|args|a)$/i.test(a.v)) { const n = args[++j]; if (n) list = (n.parts && n.parts.length > 1 ? n.parts : [n.v]); continue; }
      if (/^[-/]/.test(a.v)) { if (/^-(workingdirectory|redirectstandard\w+|verb|windowstyle)$/i.test(a.v)) j++; continue; }
      if (head === "start" && a.quoted && file === null && list.length === 0 && j === 0) continue; // the window title
      if (!file) file = a;
      else list.push(a.v);
    }
    if (file) {
      const inner = tokenize(list.map((x) => (/\s/.test(x) && list.length > 1 ? `"${x}"` : x)).join(" "), ps).words;
      command([file, ...inner], ps, ctx, depth + 1, out, { ...opts, piped: null, background: opts.background || !wait }, env);
    }
    return head;
  }
  if (RUNNERS.has(head)) {
    let j = 0;
    while (j < args.length && args[j].v.startsWith("-")) j += RUNNER_VALUED.has(args[j].v) ? 2 : 1;
    let script = args[j] && args[j].v;
    if (script === "exec" || script === "x" || script === "dlx") {
      let k = j + 1;
      while (k < args.length && args[k].v.startsWith("-") && args[k].v !== "--") k += RUNNER_VALUED.has(args[k].v) ? 2 : 1;
      if (args[k] && args[k].v === "--") k++;
      command(args.slice(k), ps, ctx, depth + 1, out, opts, env);
      return head;
    }
    if (["run", "run-script", "rum", "urn"].includes(script)) { j++; script = args[j] && args[j].v; }
    else if (head === "npm") return head; // npm runs a script only through run
    if (script !== "port") return head;
    push(portArgs(args.slice(j + 1)), ctx, out, opts, env);
    return head;
  }
  if (NODE_RUNNERS.has(head)) {
    const k = args.findIndex((a) => base(a.v) === "port.mjs");
    if (k >= 0) push(portArgs(args.slice(k + 1)), ctx, out, opts, env);
    return head;
  }
  return head;
}

function push(p, ctx, out, opts, env) {
  if (!p) return;
  const pick = (key) => env[key] ?? ctx.env[key] ?? process.env[Object.keys(ENV_NAMES).find((n) => ENV_NAMES[n] === key)] ?? null;
  const envPort = Number(pick("mcpPort")) || null;
  const dynamic = p.dynamic || !!opts.xargs;
  out.push({
    page: dynamic ? null : p.page,
    mcpPort: p.port ?? envPort,
    dynamic,
    background: !!(opts.background || ctx.background),
    workspace: pick("workspace") || null,
    checkout: pick("checkout") || null,
  });
}

export function portWrites(toolName, input) {
  const tool = String(toolName || "");
  if (tool !== "Bash" && tool !== "PowerShell") return [];
  const out = [];
  try {
    walk(String((input && input.command) || ""), tool === "PowerShell", { env: {}, scopes: [], background: !!(input && input.run_in_background) }, 0, out);
  } catch {
    return [];
  }
  return out;
}

// The forms the suite can't hold the error gate for, refused whatever the preflight setting: a page the command
// doesn't name (a variable, a loop, xargs), a port in the background (an error check before the write lands would
// clear it), and a port pointed at another workspace or checkout than this one. Returns the reason, or null.
// workspaceDir and checkoutDir are this workspace's; cwd is where the command starts.
export function portRefusal(ports, { workspaceDir, checkoutDir, mirrorDir, cwd, resolve }) {
  for (const p of ports) {
    if (p.dynamic) return "The port's page is given by a variable, a loop or xargs, so the suite can't tell which page this write changes or hold the turn until it passes the error check. Run one port per page, with its Module.Page name written out (npm run port -- Module.Page --apply ...).";
    if (p.background) return "This port would run in the background, so the turn could go on (and an error check could run) before the write lands. Run npm run port --apply in the foreground and wait for it.";
    const same = (v, target) => !v || !target || [cwd, mirrorDir, workspaceDir].filter(Boolean).some((from) => resolve(from, v).toLowerCase() === resolve(target).toLowerCase());
    if (!same(p.workspace, workspaceDir)) return `This port is pointed at another workspace (MIRROR_WORKSPACE=${p.workspace}), whose app, checkout and port the suite's checks here don't cover. Run it from that workspace's own session, or drop MIRROR_WORKSPACE.`;
    if (!same(p.checkout, checkoutDir)) return `This port is pointed at another checkout (MIRROR_CHECKOUT=${p.checkout}) than this workspace's (${checkoutDir}), so the restore point here wouldn't cover it. Drop MIRROR_CHECKOUT.`;
  }
  return null;
}
