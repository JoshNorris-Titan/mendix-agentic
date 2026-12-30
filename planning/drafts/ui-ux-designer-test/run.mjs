// Runs the made-up requests with the draft Designer and, where marked, with plain Claude.
// node run.mjs --url http://localhost:7796/mcp --app "<Mendix app folder>" --out <empty folder> [--only 2,4] [--arms skill,plain]
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('url'), app = arg('app') && path.resolve(arg('app')), out = arg('out') && path.resolve(arg('out'));
if (!url || !app || !out) { console.error('Give --url, --app and --out.'); process.exit(2); }
const { tail, plainTail, requests } = JSON.parse(fs.readFileSync(path.join(here, 'requests.json'), 'utf8'));
const only = arg('only')?.split(','), arms = arg('arms', 'skill,plain').split(',');
const jobs = requests.filter(r => !only || only.includes(String(r.id))).flatMap(r => arms.filter(a => a === 'skill' || r.plain).map(a => [r, a])).sort((a, b) => b[0].id - a[0].id);
// Read-only Mendix tools. lisp_run_script (Studio Pro 11.17+) can change the app, so use an 11.12 to 11.16 test app.
const tools = ['Skill', 'Read', 'Glob', 'Grep', 'ToolSearch', 'Write', 'Edit', 'Agent', 'WebSearch', 'WebFetch', 'Bash(node:*)', 'Bash(ls:*)', 'Bash(mkdir:*)', 'ReadMcpResourceTool', 'ListMcpResourcesTool',
  ...['list_modules', 'pg_read_page', 'read_file', 'glob', 'ped_find_document', 'ped_list_folder', 'ped_read_document', 'ped_get_schema'].map(t => 'mcp__mendix__' + t)].join(',');
fs.mkdirSync(out, { recursive: true });
const mcp = path.join(out, 'mcp.json'); fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { mendix: { type: 'http', url } } }));
const state = () => execFileSync('git', ['-C', app, 'status', '--porcelain'], { encoding: 'utf8' });
const before = state();
const claude = (cwd, prompt, log, resume) => new Promise(done => {
  const started = Date.now();
  const p = spawn('claude', ['-p', '--setting-sources', 'project', '--strict-mcp-config', '--mcp-config', mcp, '--allowedTools', tools, '--add-dir', app,
    '--output-format', 'stream-json', '--verbose', ...(resume ? ['--resume', resume] : [])], { cwd, env: { ...process.env, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' } });
  let s = '', e = ''; p.stdout.on('data', d => s += d); p.stderr.on('data', d => e += d); p.on('error', x => e += x);
  const t = setTimeout(() => { e += 'stopped after 90 minutes'; p.kill(); }, 90 * 60000);
  p.on('close', () => { clearTimeout(t); fs.writeFileSync(log, s);
    const lines = s.split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
    const r = lines.findLast(x => x.type === 'result');
    const agents = lines.flatMap(x => x.type === 'assistant' ? x.message.content : []).filter(c => c.type === 'tool_use' && /^(Agent|Task)$/.test(c.name)).length;
    // What it told the person before the first file or picture: the opening message, if it sent one.
    const own = lines.filter(x => x.type === 'assistant' && !x.parent_tool_use_id).flatMap(x => x.message.content), first = own.findIndex(c => c.type === 'tool_use' && c.name === 'Write');
    const said = own.slice(0, first < 0 ? own.length : first).filter(c => c.type === 'text').map(c => c.text).join('\n\n');
    done({ said, text: r?.result ?? '', id: r?.session_id, agents, minutes: ((Date.now() - started) / 60000).toFixed(1), error: r && !r.is_error ? '' : (e || r?.result || 'no output').slice(0, 300) }); });
  p.stdin.end(prompt);
});
async function run([r, arm]) {
  const cwd = path.join(out, `${arm}-${r.id}`); fs.mkdirSync(cwd, { recursive: true });
  if (arm === 'skill') {
    const s = path.join(cwd, '.claude/skills/ux-draft'); fs.cpSync(path.join(here, '../ui-ux-designer'), s, { recursive: true });
    const f = path.join(s, 'SKILL.md'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/^name: ui-ux-designer/m, 'name: ux-draft'));
  }
  const say = `${arm === 'skill' ? '/ux-draft ' : ''}${r.text}. ${(arm === 'skill' ? tail : plainTail).replace('{app}', app)}`;
  let a = await claude(cwd, say, path.join(out, `${arm}-${r.id}-log1.jsonl`)), asked = '';
  const hasPage = d => fs.readdirSync(d, { withFileTypes: true }).some(f => f.isDirectory() ? !f.name.startsWith('.') && hasPage(path.join(d, f.name)) : f.name.endsWith('.html'));
  // It asked something before drawing: answer once, then carry on.
  const named = [...a.text.matchAll(/[A-Z]:[\\/][^`*"\n]*?\.html/g)].some(m => fs.existsSync(m[0])); // some runs save the page elsewhere
  if (a.id && !named && !hasPage(cwd)) {
    asked = `## It asked first\n\n${a.text}\n\n## The person then said\n\n${r.yes || 'yes, go ahead'}\n\n`;
    console.log(`${arm}-${r.id} asked before drawing: ${a.minutes} min`);
    a = await claude(cwd, r.yes || 'yes, go ahead', path.join(out, `${arm}-${r.id}-log1b.jsonl`), a.id);
  }
  console.log(`${arm}-${r.id} first: ${a.minutes} min, ${a.agents} helpers ${a.error}`);
  const copy = path.join(out, `${arm}-${r.id}-first`); fs.cpSync(cwd, copy, { recursive: true, filter: f => !f.includes('.claude') });
  const b = a.id ? await claude(cwd, r.reply, path.join(out, `${arm}-${r.id}-log2.jsonl`), a.id) : { text: '', error: 'first reply failed' };
  console.log(`${arm}-${r.id} second: ${b.minutes} min, ${b.agents} helpers ${b.error}`);
  fs.writeFileSync(path.join(out, `${arm}-${r.id}-chat.md`), `# Request ${r.id}\n\n${say}\n\n${asked}## While working, before the first file\n\n${a.said || '(nothing)'}\n\n## First reply\n\n${a.text}\n\n## The person then said\n\n${r.reply}\n\n## Second reply\n\n${b.text}\n`);
}
await Promise.all(Array.from({ length: Number(arg('at-once', 4)) }, async () => { while (jobs.length) await run(jobs.shift()); }));
console.log(state() === before ? 'The app has no new changes.' : 'THE APP CHANGED:\n' + state());
