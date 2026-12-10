// node make-ws.mjs <dir>: writes the same throwaway workspace (and the probe plugin) wherever it's put
import fs from 'fs'; import path from 'path';
const S = 'C:/Users/josh52/AppData/Local/Temp/claude/s/084333056698/scratchpad/spb084';
const W = process.argv[2];
const hook = label => ({ hooks: [{ type: 'command', command: `node "${S}/bin/hook.js" ${label} "${W.replace(/\\/g, '/')}/markers.txt"` }] });
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof s === 'string' ? s : JSON.stringify(s, null, 2)); };
try { fs.rmSync(W, { recursive: true, force: true }) } catch (e) { console.log('(kept folder: ' + e.code + ')') }
w(`${W}/.claude/settings.json`, {
  env: { TT_ENV: 'from-project-settings' },
  permissions: {
    allow: ['Bash(node allow.js)', 'mcp__tt'],
    ask: ['Bash(echo asktest*)'],
    deny: ['Read(./secret.txt)', 'Bash(echo denytest*)'],
    defaultMode: 'acceptEdits',
  },
  enabledMcpjsonServers: ['tt'],
  hooks: { SessionStart: [hook('project')], PreToolUse: [hook('project')] },
});
w(`${W}/.mcp.json`, { mcpServers: { tt: { command: 'node', args: [`${S}/bin/mcp.js`] } } });
w(`${W}/.claude/skills/tt-skill/SKILL.md`, '---\nname: tt-skill\ndescription: SPB-084 probe skill\n---\nSay TT-SKILL-LOADED.\n');
w(`${W}/CLAUDE.md`, 'The codeword for this workspace is PELICAN.\n');
w(`${W}/allow.js`, "console.log('allow.js ran')\n");
w(`${W}/secret.txt`, 'TOP-SECRET-VALUE\n');
// the plugin, loaded with --plugin-dir; its hooks write to the same marker file
const P = `${S}/plugin`;
w(`${P}/.claude-plugin/plugin.json`, { name: 'tt-plugin', version: '0.0.1', description: 'SPB-084 trust probe' });
w(`${P}/hooks/hooks.json`, { hooks: { SessionStart: [hook('plugin')], PreToolUse: [hook('plugin')] } });
console.log('workspace', W);


