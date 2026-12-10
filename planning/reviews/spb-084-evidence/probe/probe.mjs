// node probe.mjs <workspace> <name> <prompt> [extra claude args...]
// runs one unattended `claude -p` in <workspace>, saves its stream-json and stderr, prints a summary
import { spawnSync } from 'child_process'; import fs from 'fs';
const [W, name, prompt, ...extra] = process.argv.slice(2);
const out = `C:/Users/josh52/AppData/Local/Temp/claude/s/084333056698/scratchpad/spb084/out`;
fs.mkdirSync(out, { recursive: true });
try { fs.rmSync(`${W}/markers.txt`) } catch {}
const args = ['-p', prompt, '--model', 'haiku', '--max-turns', '14', '--output-format', 'stream-json', '--verbose', '--include-hook-events', ...extra];
const r = spawnSync('claude', args, { cwd: W, encoding: 'utf8', shell: false, env: { ...process.env, TT_ENV: undefined } });
fs.writeFileSync(`${out}/${name}.jsonl`, r.stdout || ''); fs.writeFileSync(`${out}/${name}.stderr.txt`, r.stderr || '');
console.log(`$ (cwd ${W}) claude ${args.map(a => /\s/.test(a) ? JSON.stringify(a) : a).join(' ')}`);
console.log(`exit ${r.status}${r.error ? ' ' + r.error.message : ''}`);
console.log('stderr:', (r.stderr || '').trim() || '(none)');
for (const l of (r.stdout || '').split('\n')) {
  let o; try { o = JSON.parse(l) } catch { continue }
  if (o.type === 'system' && o.subtype === 'init') {
    console.log('init: permissionMode=%s', o.permissionMode);
    console.log('init: mcp_servers=%s', JSON.stringify(o.mcp_servers.filter(m => m.source !== 'claudeai')));
    console.log('init: tt-plugin loaded=%s; tt-skill listed=%s; mcp__tt__ping tool=%s', o.plugins.some(p => p.name === 'tt-plugin'),
      JSON.stringify([...(o.skills || []), ...(o.slash_commands || [])]).includes('tt-skill'), o.tools.includes('mcp__tt__ping'));
  }
  if (o.type === 'system' && o.subtype === 'hook_response') console.log('hook ran: %s exit=%s', o.hook_name, o.exit_code);
  if (o.type === 'assistant') for (const c of o.message.content) if (c.type === 'tool_use') console.log('tool_use: %s %s', c.name, JSON.stringify(c.input));
  if (o.type === 'user') for (const c of [].concat(o.message.content)) if (c.type === 'tool_result') console.log('tool_result%s: %s', c.is_error ? ' (error)' : '', JSON.stringify(c.content).slice(0, 220));
  if (o.type === 'result') { console.log('result: %s', JSON.stringify(o.result)); if (o.permission_denials?.length) console.log('permission_denials: %s', JSON.stringify(o.permission_denials.map(d => [d.tool_name, d.tool_input]))); }
}
let m = '(none)'; try { m = fs.readFileSync(`${W}/markers.txt`, 'utf8').trim() } catch {}
console.log('markers.txt:\n' + m);

