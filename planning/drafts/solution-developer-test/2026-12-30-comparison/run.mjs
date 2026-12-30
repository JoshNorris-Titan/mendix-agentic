// node run.mjs <run> <side> <job>
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const S = path.dirname(fileURLToPath(import.meta.url)), [run, side, job] = process.argv.slice(2), ws = `C:/Users/josh52/Mendix/sd-cmp-${run}-proof`;
const R = JSON.parse(fs.readFileSync(S + '/requests.json', 'utf8'))[job], out = `${S}/runs/${run}`;
// both sides get exactly this list
const tools = ['Skill', 'Read', 'Glob', 'Grep', 'ToolSearch', 'Write', 'Edit', 'Agent', 'Workflow', 'TaskOutput', ...['node', 'ls', 'mkdir', 'cat', 'find', 'grep', 'head', 'tail', 'wc', 'sed', 'echo', 'cp', 'sleep', 'curl', 'git status', 'git log', 'git diff', 'git show', 'git rev-parse', 'git fetch', 'git -C'].map(x => `Bash(${x}:*)`),
  ...['Get-CimInstance', 'Get-Process', 'Get-ChildItem', 'Get-Content', 'node'].map(x => `PowerShell(${x}:*)`), 'ReadMcpResourceTool', 'ListMcpResourcesTool', 'mcp__mendix'].join(',');
const ask = `${R.title}.\n\n${R.summary.join('\n\n')}\n\nIt's done when:\n${R.criteria.map(c => '- ' + c).join('\n')}\n\nDesign: ${R.design}\n\nThis has all been agreed.`;
const signins = 'Test sign-ins: demo_staff / 4Dg61EUq7EJk for staff, demo_manager / eA3zv2YL2kLF for a manager.';
const first = side === 'today' ? `/mendix-agentic:solution-architect ${R.ticket}. ${ask} The summary and design are approved and recorded. ${signins} Stop when the code review is finished and its findings are dealt with; the QA Tester comes later, separately.` : `/sd-draft ${ask} ${signins}`;
const replies = side === 'today' ? ['Approved, go with your recommendations. Go ahead and build it.', 'Go with the review level you recommend.'] : ['No to both, go with your recommendations.'];
const claude = (say, n, resume) => new Promise(done => {
  const t0 = Date.now(), p = spawn('claude', ['-p', '--model', 'claude-opus-5-6', '--setting-sources', 'project', '--strict-mcp-config', '--mcp-config', ws + '/.mcp.json', '--allowedTools', tools, ...(side === 'today' ? ['--plugin-dir', S + '/suite', '--add-dir', S + '/suite'] : []),
    '--output-format', 'stream-json', '--verbose', ...(resume ? ['--resume', resume] : [])], { cwd: ws, env: { ...process.env, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', CLAUDE_PROJECT_DIR: ws } });
  const f = fs.createWriteStream(`${out}-log${n}.jsonl`); let s = '', e = '';
  p.stdout.on('data', d => { s += d; f.write(d); }); p.stderr.on('data', d => e += d); p.on('error', x => e += x);
  const t = setTimeout(() => { e += 'stopped after 75 minutes'; p.kill(); }, 75 * 60000);
  p.on('close', () => { clearTimeout(t); f.end(); const r = s.split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }).findLast(x => x.type === 'result');
    done({ text: r?.result ?? '', id: r?.session_id, cost: r?.total_cost_usd ?? 0, min: (Date.now() - t0) / 60000, denied: r?.permission_denials?.length ?? 0, error: r && !r.is_error ? '' : (e || r?.result || 'no output').slice(0, 300) }); });
  p.stdin.end(say);
});
const stops = t => /^#+ *(questions|review level)/im.test(t) || /\?\s*$/.test(t.trim());
let say = first, id, n = 0, chat = `# ${job}\n`, sum = { run, side, job, min: 0, turns: 0, denied: 0, steps: [] };
while (say) {
  const a = await claude(say, ++n, id); id = a.id; sum.min += a.min; sum.turns = n; sum.denied += a.denied; sum.steps.push([a.min.toFixed(1), a.cost.toFixed(2)]);
  chat += `\n## The person\n\n${say}\n\n## The answer (${a.min.toFixed(1)} min)\n\n${a.text || a.error}\n`; fs.writeFileSync(out + '-chat.md', chat); sum.error = a.error; sum.id = id; fs.writeFileSync(out + '-sum.json', JSON.stringify(sum, null, 1));
  if (!id || a.error) break;
  say = n === 1 || (n < 8 && stops(a.text)) ? replies.shift() ?? 'Go with your recommendation.' : '';
}
console.log(JSON.stringify(sum));
