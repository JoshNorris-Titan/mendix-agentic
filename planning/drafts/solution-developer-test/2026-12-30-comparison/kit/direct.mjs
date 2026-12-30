// Ask the running app directly, over HTTP, signed in as one of b.mjs's two test people (b.mjs `js:` can't: Studio Pro has no evaluate tool).
// node direct.mjs <app port> <staff|manager> <op:operationId | xpath | {"action":...} json> [more...]      Signs out at the end.
// op: replays a retrieve listed in <app folder>/deployment/model/operations.json. xpath always answers 560 here: strict mode is on.
import fs from 'node:fs';
const [ap, who, ...asks] = process.argv.slice(2), base = `http://localhost:${ap}`;
const src = fs.readFileSync(new URL('./b.mjs', import.meta.url), 'utf8');
const [, user, pw] = new RegExp(who + `: \\['([^']+)', '([^']+)'\\]`).exec(src);
const jar = {}; let token = '';
const post = async b => {
  const r = await fetch(base + '/xas/', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', cookie: Object.entries(jar).map(e => e.join('=')).join('; '), ...(token && { 'x-csrf-token': token }) }, body: JSON.stringify(b) });
  for (const c of r.headers.getSetCookie()) { const [k, ...v] = c.split(';')[0].split('='); jar[k] = v.join('='); }
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch {} return { status: r.status, t, j };
};
const l = await post({ action: 'login', params: { username: user, password: pw } });
const s = await post({ action: 'get_session_data', params: { offline: false, referrer: '', deviceType: 'Desktop', profile: '', timezoneoffset: 360, timezoneId: 'America/Chicago', preferredLanguages: ['en-US'], version: 2 } });
token = s.j?.csrftoken || ''; console.log(`${who}: login ${l.status}, session ${s.status}, token ${!!token}`);
for (const a of asks) {
  const b = a.startsWith('op:') ? { action: 'runtimeOperation', operationId: a.slice(3), params: {}, options: { offset: 0, amount: 50, sort: [], wantCount: true, extraXpath: '' }, changes: {}, objects: [] } : a[0] === '{' ? JSON.parse(a) : { action: 'retrieve_by_xpath', params: { xpath: a, schema: { amount: 50 }, count: true, aggregates: false }, changes: {}, objects: [] };
  const r = await post(b); console.log(`## ${a}\nHTTP ${r.status} count=${r.j?.count} rows=${r.j?.resultGuids?.length}\n${r.t.slice(0, 260)}`);
}
const o = await post({ action: 'logout', params: {} }); console.log('logout', o.status);
