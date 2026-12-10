// node probe.mjs run <workspace> <outDir> <name> <prompt> [extra claude args...]
//   runs one unattended `claude -p` in <workspace>, writes <outDir>/<name>.stderr.txt and <name>.summary.txt
//   (the raw stream-json goes to <outDir>/<name>.jsonl), and prints the summary
// node probe.mjs summarize <jsonl> [<markers.txt>]   prints the summary of a saved run
import { spawnSync } from 'child_process'; import fs from 'fs';

function summarize(jsonl) {
  const s = [];
  for (const l of jsonl.split('\n')) {
    let o; try { o = JSON.parse(l) } catch { continue }
    if (o.type === 'system' && o.subtype === 'init') {
      s.push(`init: permissionMode=${o.permissionMode}`);
      s.push(`init: mcp_servers=${JSON.stringify(o.mcp_servers.filter(m => m.source !== 'claudeai'))}`);
      s.push(`init: tt-plugin loaded=${o.plugins.some(p => p.name === 'tt-plugin')}; tt-skill listed=${JSON.stringify([...(o.skills || []), ...(o.slash_commands || [])]).includes('tt-skill')}; mcp__tt__ping tool=${o.tools.includes('mcp__tt__ping')}`);
    }
    if (o.type === 'system' && o.subtype === 'hook_response') s.push(`hook ran: ${o.hook_name} exit=${o.exit_code}`);
    if (o.type === 'assistant') for (const c of o.message.content) if (c.type === 'tool_use') s.push(`tool_use: ${c.name} ${JSON.stringify(c.input)}`);
    if (o.type === 'user') for (const c of [].concat(o.message.content)) if (c.type === 'tool_result') s.push(`tool_result${c.is_error ? ' (error)' : ''}: ${JSON.stringify(c.content).slice(0, 220)}`);
    if (o.type === 'result') {
      s.push(`result: ${JSON.stringify(o.result)}`);
      if (o.permission_denials?.length) s.push(`permission_denials: ${JSON.stringify(o.permission_denials.map(d => [d.tool_name, d.tool_input]))}`);
    }
  }
  return s.join('\n');
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === 'summarize') {
  let out = summarize(fs.readFileSync(rest[0], 'utf8'));
  if (rest[1]) out += '\nmarkers.txt:\n' + fs.readFileSync(rest[1], 'utf8').trim();
  console.log(out);
} else if (mode === 'run') {
  const [W, outDir, name, prompt, ...extra] = rest;
  fs.mkdirSync(outDir, { recursive: true });
  try { fs.rmSync(`${W}/markers.txt`) } catch {}
  const args = ['-p', prompt, '--model', 'haiku', '--max-turns', '14', '--output-format', 'stream-json', '--verbose', '--include-hook-events', ...extra];
  const env = { ...process.env }; delete env.TT_ENV;
  const r = spawnSync('claude', args, { cwd: W, encoding: 'utf8', shell: false, env });
  fs.writeFileSync(`${outDir}/${name}.jsonl`, r.stdout || ''); fs.writeFileSync(`${outDir}/${name}.stderr.txt`, r.stderr || '');
  let m = '(none)'; try { m = fs.readFileSync(`${W}/markers.txt`, 'utf8').trim() } catch {}
  const text = [`$ (cwd ${W}) claude ${args.map(a => /\s/.test(a) ? JSON.stringify(a) : a).join(' ')}`,
    `exit ${r.status}${r.error ? ' ' + r.error.message : ''}`, `stderr: ${(r.stderr || '').trim() || '(none)'}`,
    summarize(r.stdout || ''), 'markers.txt:', m].join('\n');
  fs.writeFileSync(`${outDir}/${name}.summary.txt`, text + '\n');
  console.log(text);
} else { console.error('usage: probe.mjs run|summarize ...'); process.exit(2); }
