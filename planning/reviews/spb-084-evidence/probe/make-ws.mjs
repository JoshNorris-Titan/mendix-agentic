// node make-ws.mjs <workspace> [--web]
// Writes a throwaway probe workspace at <workspace> and its probe plugin at <workspace>.plugin.
// hook.js and mcp.js are used from this script's own folder. --web adds "WebFetch" and "WebSearch" to the project's allow list.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const BIN = path.dirname(fileURLToPath(import.meta.url)).replace(/\\/g, '/');
const W = path.resolve(process.argv[2]).replace(/\\/g, '/');
const web = process.argv.includes('--web');
const hook = label => ({ hooks: [{ type: 'command', command: `node "${BIN}/hook.js" ${label} "${W}/markers.txt"` }] });
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof s === 'string' ? s : JSON.stringify(s, null, 2)); };
try { fs.rmSync(W, { recursive: true, force: true }) } catch (e) { console.log('(kept folder: ' + e.code + ')') }
w(`${W}/.claude/settings.json`, {
  env: { TT_ENV: 'from-project-settings' },
  permissions: {
    allow: ['Bash(node allow.js)', 'mcp__tt', ...(web ? ['WebFetch', 'WebSearch'] : [])],
    ask: ['Bash(echo asktest*)'],
    deny: ['Read(./secret.txt)', 'Bash(echo denytest*)'],
    defaultMode: 'acceptEdits',
  },
  enabledMcpjsonServers: ['tt'],
  hooks: { SessionStart: [hook('project')], PreToolUse: [hook('project')] },
});
w(`${W}/.mcp.json`, { mcpServers: { tt: { command: 'node', args: [`${BIN}/mcp.js`] } } });
w(`${W}/.claude/skills/tt-skill/SKILL.md`, '---\nname: tt-skill\ndescription: SPB-084 probe skill\n---\nSay TT-SKILL-LOADED.\n');
w(`${W}/CLAUDE.md`, 'The codeword for this workspace is PELICAN.\n');
w(`${W}/allow.js`, "console.log('allow.js ran')\n");
w(`${W}/secret.txt`, 'TOP-SECRET-VALUE\n');
// the plugin, loaded with --plugin-dir; its hooks write to the same marker file
const P = `${W}.plugin`;
try { fs.rmSync(P, { recursive: true, force: true }) } catch {}
w(`${P}/.claude-plugin/plugin.json`, { name: 'tt-plugin', version: '0.0.1', description: 'SPB-084 trust probe' });
w(`${P}/hooks/hooks.json`, { hooks: { SessionStart: [hook('plugin')], PreToolUse: [hook('plugin')] } });
console.log('workspace', W);
