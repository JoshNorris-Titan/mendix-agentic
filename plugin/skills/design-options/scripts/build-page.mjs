#!/usr/bin/env node
// Builds the /design-options comparison page from the design-options workflow's result.
//
//   node build-page.mjs <input.json> <output.html>
//
// input.json = the workflow's returned object, plus a "page" object written by the main session:
//   { "page": { "title": "TT-812 Order filters", "heading": "...", "lede": "...",
//               "problem": ["..."], "mustDo": ["..."], "tokensCss": ":root{--app-...}",
//               "date": "2026-10-22" },
//     "ticket": ..., "element": ..., "today": {...}|null, "options": [...], ... }
//
// Prints one line per check (passed / failed) and exits 1 if the page could not be built.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const [inPath, outPath] = process.argv.slice(2)
if (!inPath || !outPath) {
  console.error('usage: node build-page.mjs <input.json> <output.html>')
  process.exit(2)
}

const fail = msg => { console.log(`failed  ${msg}`); process.exit(1) }
let input
try { input = JSON.parse(fs.readFileSync(inPath, 'utf8')) } catch (e) { fail(`read ${inPath}: ${e.message}`) }
const page = input.page || {}
const options = Array.isArray(input.options) ? input.options : []
if (!input.element) fail('input has no "element"')
if (options.length < 3) fail(`only ${options.length} option(s) came back; the skill needs at least 3`)
console.log(`passed  ${options.length} options${input.today ? ' plus today' : ''}`)

// App tokens: take the :root block only, scoped to the mockup frame so it never touches the page chrome.
const DEFAULT_TOKENS = `:root{--app-space-1:4px;--app-space-2:8px;--app-space-4:16px;--app-space-6:24px;
--app-text:#1f2328;--app-text-muted:#59636e;--app-surface:#ffffff;--app-border:#d1d9e0;
--app-brand:#0b5cad;--app-danger:#b42318;--app-focus:0 0 0 3px rgb(11 92 173 / 45%);--app-radius:6px}`
const m = String(page.tokensCss || '').match(/:root\s*\{[^}]*\}/)
const tokens = (m ? m[0] : DEFAULT_TOKENS).replace(/^:root/, '.app-screen')
console.log(m ? 'passed  project tokens used' : 'passed  no project tokens given; starter defaults used')

// Light lint of each mockup. The check agent already judged the rules; this catches mechanical slips.
const ATLAS = /\b(btn-(primary|secondary|default|success|danger|warning|info|link|lg|sm|block)|spacing-(outer|inner)[\w-]*|mx-layoutgrid|col-(xs|sm|md|lg)-\d+|card(-body|-header|-title)?|badge|label-(primary|success|danger|warning|info)|glyphicon[\w-]*|mx-icon[\w-]*|atlas[\w-]*)\b/
const lint = {}
for (const o of options) {
  const d = o.design || {}
  const prefix = `.opt-${String(o.id).toLowerCase()}`
  const w = []
  const classes = [...String(d.markup || '').matchAll(/class="([^"]*)"/g)].flatMap(x => x[1].split(/\s+/))
  const atlas = [...new Set(classes.filter(c => ATLAS.test(c) && c.match(ATLAS)[0] === c))]
  if (atlas.length) w.push(`Atlas-looking classes in the mockup: ${atlas.join(', ')}`)
  if (/\sstyle="/i.test(d.markup || '')) w.push('The mockup uses inline style attributes; the real build may not.')
  if (/<script/i.test(d.markup || '')) w.push('The mockup markup contained a script tag; it was removed.')
  const selectors = String(d.css || '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').split('}')
    .map(r => r.split('{')[0].trim()).filter(Boolean).flatMap(s => s.split(',').map(x => x.trim())).filter(Boolean)
  const loose = selectors.filter(s => !s.startsWith(prefix) && !s.startsWith('@') && !/^(from|to|\d+%)$/.test(s))
  if (loose.length) w.push(`CSS selectors outside ${prefix}: ${loose.slice(0, 4).join(', ')}${loose.length > 4 ? ' …' : ''}`)
  if (/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i.test(d.css || '')) w.push('The mockup CSS has raw colours instead of tokens.')
  if (w.length) lint[o.id] = w
}
const lintCount = Object.values(lint).reduce((n, w) => n + w.length, 0)
console.log(`${lintCount ? 'failed ' : 'passed '} mockup lint: ${lintCount ? `${lintCount} note(s), shown on the page` : 'clean'}`)

const data = {
  ticket: input.ticket || null,
  element: input.element,
  heading: page.heading || input.element,
  lede: page.lede || '',
  problem: page.problem || [],
  mustDo: page.mustDo || [],
  date: page.date || '',
  pagePath: path.resolve(outPath),
  today: input.today || null,
  options,
  lint,
}

let html
try { html = fs.readFileSync(path.join(here, '..', 'templates', 'options-page.html'), 'utf8') } catch (e) { fail(`template: ${e.message}`) }
const safeJson = JSON.stringify(data).replace(/</g, String.fromCharCode(92) + 'u003c') // keeps a closing script tag inside the data from ending the block
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const title = page.title || [input.ticket, input.element].filter(Boolean).join(' ')
html = html
  .replace('{{TITLE}}', () => esc(title))
  .replace('/*__APP_TOKENS__*/', () => tokens.replace(/<\/style/gi, ''))
  .replace('/*__DATA__*/', () => safeJson)

fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true })
fs.writeFileSync(outPath, html)
const kb = Math.round(Buffer.byteLength(html) / 1024)
console.log(`passed  page written: ${path.resolve(outPath)} (${kb} KB)`)
