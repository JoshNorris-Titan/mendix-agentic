// For each engine file Brookfield's mirror differs on, is its content (LF) equal to some past version of the suite's template?
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const repo = 'C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic';
const mirror = 'C:/Users/Josh/code/JoshNorris-Titan/Brookfield/mirror';
const T = 'plugins/mendix-agentic/mirror/template/';
const git = (...a) => execFileSync('git', ['-C', repo, ...a], { maxBuffer: 1 << 28 }).toString();
let out; try { out = execFileSync('node', [repo + '/plugins/mendix-agentic/mirror/engine.mjs', 'status', '--workspace', 'C:/Users/Josh/code/JoshNorris-Titan/Brookfield'], { encoding: 'utf8' }); } catch (e) { out = e.stdout; }
const files = out.split(/\r?\n/).slice(out.split(/\r?\n/).findIndex(l => l.startsWith('REFUSED'))).map(l => l.match(/^  (.+?): (.+)$/)).filter(Boolean);
const h = b => createHash('sha1').update(b.toString('utf8').replace(/\r\n/g, '\n')).digest('hex');
const known = [], unknown = [];
for (const [, p, why] of files) {
  if (!existsSync(`${mirror}/${p}`)) { unknown.push(`${p} (${why})`); continue; }
  const mine = h(readFileSync(`${mirror}/${p}`));
  // also the older starter template location, if the file was there before the split
  const commits = git('log', '--all', '--format=%H', '--', T + p, 'plugins/mendix-starter/mirror/template/' + p, 'plugins/mendix-starter/template/ui/' + p).trim().split('\n').filter(Boolean);
  let hit = false;
  for (const c of commits) for (const base of [T, 'plugins/mendix-starter/mirror/template/', 'plugins/mendix-starter/template/ui/']) {
    try { if (h(execFileSync('git', ['-C', repo, 'show', `${c}:${base}${p}`], { stdio: ['ignore', 'pipe', 'ignore'] })) === mine) { hit = true; break; } } catch {}
    if (hit) break;
  }
  (hit ? known : unknown).push(hit ? p : `${p} (${why})`);
}
console.log(`refused: ${files.length}; equal to a past suite version: ${known.length}; no match: ${unknown.length}`);
for (const u of unknown) console.log('  ' + u);
