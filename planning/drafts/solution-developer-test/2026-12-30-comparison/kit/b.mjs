// Browser steps in the running app. node b.mjs <mcp port> <app port> <step> [step...]
//  login:staff | login:manager | go:/path | snap | snap:<css or text target> | click:<target> | type:<target>=<text> | key:Tab | wait:2
// Targets are Playwright selectors, e.g. "role=button[name='Save']", "[role=row]:has-text('ORD-1005') >> role=button[name='Open']".
// Sign in as few times as you can: the test licence allows only a few sessions (error 560 = too many; stop and run the app again).
import fs from 'node:fs'; import { connect, resultText } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/plugins/mendix-agentic/lib/mcp-rpc.mjs";
const [mp, ap, ...steps] = process.argv.slice(2), P = { staff: ['demo_staff', '4Dg61EUq7EJk'], manager: ['demo_manager', 'eA3zv2YL2kLF'] }, { rpc } = await connect(mp, { client: 'mendix-agentic' });
const go = async (n, p) => { const r = await rpc('tools/call', { name: 'execute_handler', arguments: { name: 'mcp_studio-pro-playwright_browser_' + n, payload: p } }); return (r.isError ? 'ERROR ' : '') + resultText(r); };
for (const st of steps) {
  const [, k, v = ''] = /^(\w+):?([\s\S]*)$/.exec(st); let o = '';
  if (k === 'login') { await go('navigate', { url: `http://localhost:${ap}/login.html` }); await go('fill_form', { fields: [{ target: '#usernameInput', name: 'u', type: 'textbox', value: P[v][0] }, { target: '#passwordInput', name: 'p', type: 'textbox', value: P[v][1] }] }); o = (await go('click', { target: '#loginButton' })).slice(0, 200); await go('wait_for', { time: 4 }); }
  else if (k === 'go') { o = (await go('navigate', { url: `http://localhost:${ap}${v}` })).slice(0, 400); await go('wait_for', { time: 3 }); }
  else if (k === 'snap') o = await go('snapshot', v ? { target: v } : {});
  else if (k === 'click') { o = (await go('click', { target: v })).slice(0, 500); await go('wait_for', { time: 2 }); }
  else if (k === 'type') { const i = v.lastIndexOf('='); o = (await go('type', { target: v.slice(0, i), text: v.slice(i + 1) })).slice(0, 300); }
  else if (k === 'key') o = (await go('press_key', { key: v })).slice(0, 200);
  else if (k === 'wait') await go('wait_for', { time: +v });
  console.log('## ' + st + '\n' + o);
}
