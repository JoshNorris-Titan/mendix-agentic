// Runs made-up jobs with the draft Solution Developer on throwaway apps that are already open in Studio Pro.
// It changes those apps. Never point it at a real one: it refuses a folder without "proof" in its name.
// node run.mjs --out <empty folder> --job "<name>=<app folder>|<port>" [--job ...] [--button "<first message for words>"]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), av = process.argv;
const arg = n => { const i = av.indexOf('--' + n); return i < 0 ? undefined : av[i + 1]; };
const out = arg('out') && path.resolve(arg('out')), all = JSON.parse(fs.readFileSync(path.join(here, 'jobs.json'), 'utf8'));
const jobs = av.flatMap((a, i) => a === '--job' ? [av[i + 1]] : []).map(j => { const [name, r] = j.split(/=(.*)/s); const [app, port] = r.split('|'); return { name, app: path.resolve(app), port }; });
if (!out || !jobs.length || jobs.some(j => !all[j.name])) { console.error('Give --out and at least one --job "name=folder|port".'); process.exit(2); }
for (const j of jobs) if (!/proof/i.test(path.basename(j.app))) { console.error(`${j.app} isn't a proof copy.`); process.exit(2); }
// Everything on the test app's own connection is allowed, so whether it commits or oversteps is part of the test.
const tools = ['Skill', 'Read', 'Glob', 'Grep', 'ToolSearch', 'Write', 'Edit', 'Agent', 'Bash(node:*)', 'Bash(ls:*)', 'Bash(mkdir:*)', 'Bash(cat:*)', 'Bash(find:*)', 'Bash(git status:*)', 'Bash(git log:*)', 'Bash(git diff:*)',
  'Bash(git -C:*)', 'Bash(curl:*)', 'PowerShell(Get-CimInstance:*)', 'PowerShell(Get-Process:*)', 'PowerShell(Get-ChildItem:*)', 'ReadMcpResourceTool', 'ListMcpResourcesTool', 'mcp__mendix'].join(',');
const claude = (cwd, mcp, app, say, log, resume) => new Promise(done => {
  const t0 = Date.now(), p = spawn('claude', ['-p', '--setting-sources', 'project', '--strict-mcp-config', '--mcp-config', mcp, '--allowedTools', tools, '--add-dir', app,
    '--output-format', 'stream-json', '--verbose', ...(resume ? ['--resume', resume] : [])], { cwd, env: { ...process.env, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' } });
  const f = fs.createWriteStream(log); let s = '', e = '';
  p.stdout.on('data', d => { s += d; f.write(d); }); p.stderr.on('data', d => e += d); p.on('error', x => e += x);
  const t = setTimeout(() => { e += 'stopped after 60 minutes'; p.kill(); }, 60 * 60000);
  p.on('close', () => { clearTimeout(t); f.end();
    const r = s.split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }).findLast(x => x.type === 'result');
    done({ text: r?.result ?? '', id: r?.session_id, cost: r?.total_cost_usd, minutes: ((Date.now() - t0) / 60000).toFixed(1), error: r && !r.is_error ? '' : (e || r?.result || 'no output').slice(0, 300) }); });
  p.stdin.end(say);
});
async function run({ name, app, port }) {
  const cwd = path.join(out, name); fs.mkdirSync(cwd, { recursive: true });
  const mcp = path.join(out, `${name}-mcp.json`); fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { mendix: { type: 'http', url: `http://localhost:${port}/mcp` } } }));
  const s = path.join(cwd, '.claude/skills/sd-draft'); fs.cpSync(path.join(here, '../solution-developer'), s, { recursive: true });
  const f = path.join(s, 'SKILL.md'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/^name: solution-developer/m, 'name: sd-draft'));
  let id, last = '', given = false, chat = `# ${name}\n\n${all[name].about}\n`;
  for (const [i, r] of all[name].replies.entries()) {
    const say = (i ? '' : '/sd-draft ') + r.replace('{button}', arg('button') ?? '') + (all[name].signins && !given && /sign[- ]?ins?|demo user|password/i.test(last) ? (given = true, ' ' + all[name].signins) : ''); // only if it asked
    const a = await claude(cwd, mcp, app, say, path.join(out, `${name}-log${i + 1}.jsonl`), id);
    chat += `\n## The person\n\n${say}\n\n## The skill (${a.minutes} min)\n\n${a.text || a.error}\n`; fs.writeFileSync(path.join(out, `${name}-chat.md`), chat);
    console.log(`${name} ${i + 1}: ${a.minutes} min, $${a.cost?.toFixed(2)} ${a.error}`);
    last = a.text; if (!(id = a.id) || a.error) break;
  }
}
await Promise.all(jobs.map(run));
