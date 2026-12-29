// Runs the made-up requests with the draft skill and with plain Claude, then writes pairs for blind judging.
// node run.mjs --url http://localhost:7796/mcp [--only 4,5] [--arms skill,plain] [--out <empty folder>]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('url'); if (!url) { console.error('Give --url, the test app\'s Studio Pro address.'); process.exit(2); }
const out = path.resolve(arg('out', fs.mkdtempSync(path.join(os.tmpdir(), 'pm-test-'))));
const { tail, reply, requests } = JSON.parse(fs.readFileSync(path.join(here, 'requests.json'), 'utf8'));
const only = arg('only')?.split(','), arms = arg('arms', 'skill,plain').split(',');
const todo = requests.filter(r => !only || only.includes(String(r.id)));
// Read-only tools. lisp_run_script (Studio Pro 11.17+) is left out because it can also change the app: use an 11.12 to 11.16 test app.
const tools = ['Skill', 'Read', 'Glob', 'Grep', 'ToolSearch', 'Write', 'ReadMcpResourceTool', 'ListMcpResourcesTool',
  ...['list_modules', 'pg_read_page', 'read_file', 'glob', 'ped_find_document', 'ped_list_folder', 'ped_read_document', 'ped_get_schema'].map(t => 'mcp__mendix__' + t)].join(',');
fs.mkdirSync(out, { recursive: true });
const mcp = path.join(out, 'mcp.json'); fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { mendix: { type: 'http', url } } }));
const claude = (cwd, prompt, resume) => new Promise(done => {
  const p = spawn('claude', ['-p', '--setting-sources', 'project', '--strict-mcp-config', '--mcp-config', mcp, '--allowedTools', tools,
    '--output-format', 'json', ...(resume ? ['--resume', resume] : [])], { cwd });
  let s = '', e = ''; p.stdout.on('data', d => s += d); p.stderr.on('data', d => e += d); p.on('error', x => e += x);
  const t = setTimeout(() => p.kill(), 240000);
  p.on('close', () => { clearTimeout(t); try { let j = JSON.parse(s); if (Array.isArray(j)) j = j.find(x => x.type === 'result'); done({ text: j.result ?? '', id: j.session_id }); } catch { done({ text: '', error: (e || s || 'no output').slice(0, 300) }); } });
  p.stdin.end(prompt);
});
async function run(r, arm) {
  const cwd = path.join(out, `${arm}-${r.id}`); fs.mkdirSync(cwd, { recursive: true });
  if (arm === 'skill') {
    const s = path.join(cwd, '.claude/skills/pm-draft'); fs.cpSync(path.join(here, '../project-manager'), s, { recursive: true });
    const f = path.join(s, 'SKILL.md'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/^name: project-manager/m, 'name: pm-draft'));
  }
  const a = await claude(cwd, `${arm === 'skill' ? '/pm-draft ' : ''}${r.text}. ${tail}`);
  const b = a.id ? await claude(cwd, reply, a.id) : { text: '', error: 'first reply failed' };
  const files = fs.readdirSync(cwd).filter(f => f.endsWith('.md')).map(f => `\n## File saved: ${f}\n\n${fs.readFileSync(path.join(cwd, f), 'utf8')}\n`).join('');
  console.log(`${r.id} ${arm}: ${a.text.length} then ${b.text.length} characters${files ? ', saved a file' : ''}${a.error || b.error ? ' FAILED ' + (a.error || b.error) : ''}`);
  return `## First reply\n\n${a.text}\n\n## The person then said: "${reply}"\n\n## Second reply\n\n${b.text}\n${files}`.replaceAll(`${arm}-${r.id}`, 'work').replace(/\/?pm-draft/g, '');
}
const key = {}; fs.mkdirSync(path.join(out, 'judge'), { recursive: true });
for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(async r => {
  const order = Math.random() < 0.5 ? [...arms] : [...arms].reverse(), got = Object.fromEntries(await Promise.all(arms.map(async a => [a, await run(r, a)])));
  key[r.id] = order;
  fs.writeFileSync(path.join(out, 'judge', `request-${r.id}.md`), `# Request ${r.id}\n\n"${r.text}. ${tail}"\n` + order.map((a, n) => `\n=================== VERSION ${'AB'[n]} ===================\n\n${got[a]}`).join('\n'));
}));
fs.writeFileSync(path.join(out, 'key.json'), JSON.stringify(key, null, 1));
console.log('Pairs to judge: ' + path.join(out, 'judge') + '\nWhich is which (never show a judge): ' + path.join(out, 'key.json'));
