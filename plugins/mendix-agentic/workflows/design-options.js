export const meta = {
  name: 'design-options',
  description: 'Gate 1 design levels 3-4: 2-7 helper agents each design a different take on the part of the screen that changes, several designs each, in the markup Mendix renders; returns them for the Gate 1 page',
  whenToUse: 'Called by the gate-1-understand skill (through the design-options skill) at design level 3 or 4. The script cannot write files: the main session saves the designs into the Gate 1 page JSON and builds the page with build-gate1-page.mjs.',
  phases: [
    { title: 'Directions', detail: 'one agent proposes one distinct direction per design agent, skipped when the main session supplies them' },
    { title: 'Design', detail: 'one agent per direction, each drawing designsPerAgent designs within it' },
    { title: 'Check', detail: "one agent per design agent checks its designs against the project's screen rules and the Mendix markup reference" },
  ],
}

// args: {
//   ticket?: string, element: string, brief: string,
//   mustDo?: string[], constraints?: string[], readFirst?: string[],
//   projectFacts?: string,      // what `node lib/settings.mjs review` prints in the workspace, word for word
//   themeCss?: string,          // path to the app's compiled theme (compile-theme.mjs --out), read only
//   markupGuide?: string,       // path to gate-1-understand/reference/widget-markup.md (default: under CLAUDE_PLUGIN_ROOT)
//   level?: 3 | 4,              // Gate 1 design level; sets the defaults and the allowed ranges below
//   agents?: number,            // design agents: level 3 = 2-4 (default 3), level 4 = 5-7 (default 6)
//   designsPerAgent?: number,   // 1-3 (defaults: level 3 = 2, level 4 = 2)
//   directions?: string[],      // one per agent; their count sets agents and skips the directions agent
//   rerun?: boolean,            // redraw only the given directions (some came back empty): needs directions; 1 to the
//                               // level's top agent count; the lower bounds don't apply; firstId + designs <= the level's top
//   firstId?: integer >= 0,     // ids start this many letters in. A rerun passes the first run's agents x designsPerAgent
//                               // (the highest id index in hand + 1), so new ids never reuse a dropped agent's slots
// }
// Totals: level 3 = 6-8 designs, level 4 = 10-15 designs; a combination outside its level's range is refused.
// Returns { ticket, element, level, agents, designsPerAgent, directions, designs: [{ id, agent, direction, ...design }], checks, dropped }.

const a = args || {}
if (!a.element || !a.brief) throw new Error('design-options: element and brief are required')
const LEVELS = {
  3: { agents: [2, 4], total: [6, 8], defaultAgents: 3, defaultPer: 2 },
  4: { agents: [5, 7], total: [10, 15], defaultAgents: 6, defaultPer: 2 },
}
const list = x => (Array.isArray(x) ? x.filter(s => typeof s === 'string' && s.trim()) : [])
const level = a.level === undefined ? 3 : Number(a.level)
const L = LEVELS[level]
if (!L) throw new Error('design-options: level must be 3 or 4 (levels 1 and 2 are drawn by the main session, with no helper agents)')
const given = list(a.directions)
if (a.rerun !== undefined && typeof a.rerun !== 'boolean') throw new Error(`design-options: rerun must be true or false; got ${JSON.stringify(a.rerun)}`)
const rerun = a.rerun === true
if (rerun && !given.length) throw new Error('design-options: a rerun names the directions to redraw (directions)')
const agents = given.length || (a.agents === undefined ? L.defaultAgents : Number(a.agents))
const designsPerAgent = a.designsPerAgent === undefined ? L.defaultPer : Number(a.designsPerAgent)
const minAgents = rerun ? 1 : L.agents[0]
if (!Number.isInteger(agents) || agents < minAgents || agents > L.agents[1]) {
  throw new Error(`design-options: level ${level} uses ${minAgents}-${L.agents[1]} design agents${rerun ? ' on a rerun' : ''}; got ${agents}`)
}
if (!Number.isInteger(designsPerAgent) || designsPerAgent < 1 || designsPerAgent > 3) {
  throw new Error(`design-options: designsPerAgent must be 1-3; got ${designsPerAgent}`)
}
const total = agents * designsPerAgent
if ((!rerun && total < L.total[0]) || total > L.total[1]) {
  throw new Error(`design-options: level ${level} makes ${L.total[0]}-${L.total[1]} designs; ${agents} agents x ${designsPerAgent} = ${total}`)
}
if (a.firstId !== undefined && !(Number.isInteger(a.firstId) && a.firstId >= 0)) throw new Error(`design-options: firstId must be a whole number from 0; got ${JSON.stringify(a.firstId)}`)
const firstId = a.firstId === undefined ? 0 : a.firstId
if (rerun && firstId + total > L.total[1]) {
  throw new Error(`design-options: a level ${level} rerun can't go past design ${L.total[1]}: firstId ${firstId} + ${total} = ${firstId + total} (draw fewer per agent, or draw the rest yourself)`)
}
const ids = Array.from({ length: total }, (_, k) => firstId + k).map(i => (i < 26 ? String.fromCharCode(65 + i) : `Z${i - 25}`))
const idsFor = i => ids.slice(i * designsPerAgent, (i + 1) * designsPerAgent)

const guide = (a.markupGuide && String(a.markupGuide).trim()) || '${CLAUDE_PLUGIN_ROOT}/skills/gate-1-understand/reference/widget-markup.md'
const themeLine = a.themeCss && String(a.themeCss).trim()
  ? `The app's compiled theme (read only; search it for the classes you use): ${String(a.themeCss).trim()}`
  : `The app's compiled theme was not given: use only classes that the markup reference names or that the app's own theme module defines (read its themesource SCSS, read only).`

const CONTEXT = [
  `Ticket: ${a.ticket || '(none)'}`,
  `The part of the screen that changes: ${a.element}`,
  ``,
  `What is being asked for:`,
  a.brief,
  list(a.mustDo).length ? `\nWhat a good design must do:\n- ${list(a.mustDo).join('\n- ')}` : '',
  list(a.constraints).length ? `\nAlready decided (do not reopen):\n- ${list(a.constraints).join('\n- ')}` : '',
  list(a.readFirst).length ? `\nYou may read these for context (read only): ${list(a.readFirst).join(', ')}` : '',
].join('\n')

// Which screen rules apply (SPB-170): the starter's only for a project marked conventions: "starter"; any other
// project designs to its own rule files. projectFacts is what `node lib/settings.mjs review` prints in the
// workspace, passed through word for word; its "House style:" line says which. Not given: each agent works it out.
const facts = typeof a.projectFacts === 'string' && a.projectFacts.trim() ? a.projectFacts.trim() : null
const starter = facts ? /^House style: starter\b/m.test(facts) : null
// Standard Mendix mode (SPB-149): the facts carry a Widgets line only when the project turns it on. Then Mendix's own
// widgets are the designs' building blocks, whatever the house style says about widgets.
const standard = facts ? /^Widgets: standard Mendix mode\b/m.test(facts) : false
const STANDARD_RULES = `- Standard Mendix mode is on for this project: design with Mendix's own widgets. A table is a Data grid 2 (its own column headers, sorting, filters and paging); layout grid, group box, tab container, combo box and the app's Marketplace widgets are fine where they fit. Don't design a hand-built replacement for a stock widget.`

const STARTER_RULES = `- No Atlas: no Atlas classes (btn-primary, spacing-outer-*, card, badge or other Atlas helpers), no design properties, building blocks, page templates, Atlas layouts or Atlas icons.
` + (standard
  ? STANDARD_RULES + `\n- Styling is through the project's own classes, never design properties; tables page on the server, never an unbounded list or "Load more".`
  : `- Layout is containers using flexbox or CSS grid through the project's own classes. No layout grid, group box or table widget. Tables are hand-built CSS-grid tables with server-side paging and Previous/Next, never an unbounded list or "Load more".`) + `
- Colours, spacing and radius come only from the theme's variables (its :root custom properties). No raw colours in a rule. No inline styles in the real build.
- Data changes go through a button that calls a microflow; no default Save/Cancel/Delete buttons. ${standard ? "Filters a Data grid 2 doesn't have itself" : "Filters, sort, paging"}, mode and error text live on a non-persistent holder object.
- Different scenarios share one page and switch parts with conditional visibility.`

// True on every project: what the Studio Pro connection can build, and the accessibility floor.
const SHARED_RULES = `- No snippets, no new layouts, no nanoflows (the connection cannot create them).
- Every widget gets a meaningful name. Empty, loading and error states are designed, not left blank.
- WCAG 2.2 AA: text 4.5:1 against its background (3:1 for large text and control borders); every input has a visible label; icon-only controls have a text alternative; status never shown by colour alone; everything reachable and operable by keyboard; focus visible; targets at least 24x24 px.`

const OWN_RULES = `This project follows its own screen and styling rules, not the starter's: read every rule file named in the project facts (read only) and design to what they say about screens, styling, layout and widgets. Where they say nothing, follow how the app's existing screens are built. The starter's rules (no Atlas, CSS-grid tables, a holder object and so on) do not apply unless the project's own rules say the same.`

const RULES = (starter === true
  ? `Screen rules for this Mendix app (the starter's house style; built over the Studio Pro connection):\n${STARTER_RULES}\n${SHARED_RULES}`
  : starter === false
    ? `Screen rules for this Mendix app (built over the Studio Pro connection):\n${OWN_RULES}\n${standard ? STANDARD_RULES + '\n' : ''}${SHARED_RULES}`
    : `Screen rules for this Mendix app (built over the Studio Pro connection):\n` +
      `Project facts: not given. Run node "\${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" review in the workspace (read only). ` +
      `If its House style line says starter, these starter rules apply:\n${STARTER_RULES}\n` +
      `Otherwise: ${OWN_RULES}\n` +
      `If its output has a "Widgets: standard Mendix mode" line, this replaces every rule above about which widgets to use (layout grid, group box, table widget, hand-built tables):\n${STANDARD_RULES}\n` +
      `On every project:\n${SHARED_RULES}`) +
  (facts ? `\n\nProject facts:\n${facts}` : '')

const CHECK_BREAKS = starter === true
  ? `Atlas use, inline styles, raw colours, ${standard ? '' : 'a layout grid or table widget, '}unbounded lists, default Save buttons, anything needing a snippet, layout or nanoflow, contrast below AA (work it out from the theme's colours), unlabelled inputs, colour-only status, keyboard dead ends, new CSS that restyles existing classes instead of adding new ones, script reaching outside root`
  : `anything the project's own rule files forbid (name the file and the rule), anything needing a snippet, layout or nanoflow, contrast below AA (work it out from the theme's colours), unlabelled inputs, colour-only status, keyboard dead ends, new CSS that restyles existing classes instead of adding new ones, script reaching outside root` +
    (starter === false ? `. Do not report a starter-only rule (Atlas, layout grid, table widget, holder object, default Save buttons) unless the project's own rules say it` : `. The starter-only rules count only when the House style line says starter`) +
    (standard ? `. Standard Mendix mode is on: a Data grid 2 or another stock or Marketplace widget is never a break`
      : starter === null ? `. If the project facts have a "Widgets: standard Mendix mode" line, a Data grid 2, layout grid, table widget or another stock or Marketplace widget is never a break` : '')

const OUTPUT_RULES = `Output contract, per design (it goes straight onto Josh's Gate 1 page, where the app's own compiled theme styles it):
- markup: the HTML the Mendix client would render for this part of the screen, built exactly from the markup reference (${guide}): the same elements, classes (the widget's own classes where the reference puts them, around the compiled part "mx-name-{WidgetName} {Class} {design-property classes}") and attributes Mendix writes, for the widgets the real build will use. Show ONLY the part that changes, in place, with a slim edge of what surrounds it (the heading above, the neighbouring widgets). Put data-g1-changed on the outermost element(s) of what changes. Realistic names, numbers and dates, never "Lorem" or "Item 1". No script tags, no inline style except where Mendix itself writes one. Use single or double quotes consistently.
- Working clicks: tabs, collapsible group boxes and combo boxes work by themselves. For a popup, put the window and underlay markup from the reference inside <div data-g1-popup id="…" hidden>, and give the button data-g1-open="#…"; data-g1-close closes it, data-g1-toggle="selector" shows or hides something.
- script: plain browser JavaScript, the body of function(root), for any other behaviour (filtering the sample rows, a button changing a status). Touch only elements inside root; no network, no storage, no endless timers. "" if none.
- css: only classes the build would add to the app's theme module, if any. Every selector must name one of those new classes. "" if none.
- frame: { width (desktop px, default 1024), pageClass (the layout's and page's classes, e.g. "layout-atlas layout-atlas-responsive-default"), minHeight (px, room for an opened popup) }.
- title (2-6 plain words), summary (one or two plain sentences: what the person sees and does), good[] and watchOut[] (plain words, no widget or technical names: Josh reads them), buildNotes[] (how it is built in Mendix, for the plan).
- Do not write, create or change any file, and do not call any write tool on the app. Read only.`

phase('Directions')
let directions = given.map(d => ({ name: d, idea: d }))
if (!directions.length) {
  const res = await agent(
    `${CONTEXT}\n\n${RULES}\n\nPropose exactly ${agents} genuinely different design directions for this part of the screen. ` +
      `Different means a different interaction or structure (where it lives, how a person finds it, how much it asks of them), not a colour or wording variant. ` +
      `Spread them from the smallest change that could work to a bolder rethink. Every direction must be buildable under the screen rules. ` +
      `Name each in 2 to 5 plain words and describe the idea in one or two plain sentences. Do not write or change any file.`,
    {
      phase: 'Directions',
      label: 'directions',
      schema: {
        type: 'object',
        required: ['directions'],
        properties: {
          directions: {
            type: 'array', minItems: agents, maxItems: agents,
            items: { type: 'object', required: ['name', 'idea'], properties: { name: { type: 'string' }, idea: { type: 'string' } } },
          },
        },
      },
    }
  )
  if (!res || !Array.isArray(res.directions)) throw new Error('design-options: the directions agent returned nothing')
  directions = res.directions.slice(0, agents)
}
log(`Level ${level}: ${agents} agents x ${designsPerAgent} designs. Directions: ${directions.map((d, i) => `${idsFor(i).join('')} ${d.name}`).join(' | ')}`)

const strArr = { type: 'array', items: { type: 'string' } }
const DESIGN = {
  type: 'object',
  required: ['title', 'summary', 'markup', 'script', 'css', 'frame', 'good', 'watchOut', 'buildNotes'],
  properties: {
    title: { type: 'string', description: '2 to 6 plain words' },
    summary: { type: 'string', description: 'One or two plain sentences: what the person sees and does' },
    markup: { type: 'string', description: 'The HTML Mendix renders for the changed part plus a slim edge; data-g1-changed on what changes' },
    script: { type: 'string', description: 'Body of function(root); empty string if none' },
    css: { type: 'string', description: 'Only new theme-module classes the build would add; empty string if none' },
    frame: { type: 'object', properties: { width: { type: 'number' }, pageClass: { type: 'string' }, minHeight: { type: 'number' } } },
    good: strArr,
    watchOut: strArr,
    buildNotes: { type: 'array', items: { type: 'string' }, description: 'How it is built in Mendix: widgets, classes, flows, visibility' },
  },
}
const DESIGNS_SCHEMA = {
  type: 'object',
  required: ['designs'],
  properties: { designs: { type: 'array', minItems: designsPerAgent, maxItems: designsPerAgent, items: DESIGN } },
}

function designPrompt(i) {
  const d = directions[i]
  const others = directions.filter((_, j) => j !== i).map(x => x.name).join('; ')
  return `${CONTEXT}\n\n${RULES}\n\n${themeLine}\nThe Mendix markup reference (read it first): ${guide}\n\n` +
    `Your direction: ${d.name}. ${d.idea}\n` +
    `Other agents are designing: ${others}. Keep yours clearly different from those.\n\n` +
    `Draw exactly ${designsPerAgent} design${designsPerAgent > 1 ? 's' : ''} within your direction` +
    (designsPerAgent > 1 ? `, each a real variant (a different placement, a different control, a different amount asked of the person), not a recolour` : '') + `. ` +
    `Design it properly: the real content and wording a user would see, the state that matters most (with many rows when that is the hard case), and how a first-time user finds it. ` +
    `It must look one-to-one with the real app: the app's own theme styles your markup, so a class Mendix would not write, or a widget drawn by hand, will show. ` +
    `Be candid in watchOut; a weakness named now is cheaper than one found after the build.\n\n` + OUTPUT_RULES
}

const CHECK_SCHEMA = {
  type: 'object',
  required: ['verdict', 'issues'],
  properties: {
    verdict: { type: 'string', enum: ['ok', 'issues'] },
    issues: {
      type: 'array',
      items: { type: 'object', required: ['design', 'rule', 'detail'], properties: { design: { type: 'string' }, rule: { type: 'string' }, detail: { type: 'string' } } },
    },
  },
}

phase('Design')
const results = await pipeline(
  directions.map((d, i) => i),
  i => agent(designPrompt(i), { phase: 'Design', label: `${idsFor(i).join('')} ${directions[i].name}`, schema: DESIGNS_SCHEMA }),
  (res, i) => {
    if (!res || !Array.isArray(res.designs) || !res.designs.length) return null
    const named = res.designs.slice(0, designsPerAgent).map((x, k) => ({ ...x, id: idsFor(i)[k] })) // our id wins over any the agent set
    return agent(
      `${RULES}\n\n${themeLine}\nThe Mendix markup reference: ${guide}\n\n` +
        `Check these proposed designs for "${a.element}" against the screen rules above and the markup reference. ` +
        `Report only real breaks: ${CHECK_BREAKS}; markup Mendix would not render for the widget it claims to be (wrong element, missing or invented class, a hand-drawn stand-in for a stock widget); nothing marked data-g1-changed. ` +
        `Also report a build note the Studio Pro connection could not carry out. Do not judge taste. Read only; write nothing.\n\nDesigns:\n${JSON.stringify(named)}`,
      { phase: 'Check', label: `check ${idsFor(i).join('')}`, schema: CHECK_SCHEMA, effort: 'medium' }
    ).then(check => ({ designs: named, check }))
  }
)

const designs = []
const checks = []
const dropped = []
directions.forEach((d, i) => {
  const r = results[i]
  if (!r) { dropped.push(`${idsFor(i).join('')} ${d.name}`); return }
  for (const x of r.designs) designs.push({ ...x, agent: i + 1, direction: d.name })
  checks.push({ direction: d.name, ids: r.designs.map(x => x.id), ...(r.check || { verdict: 'not run', issues: [] }) })
})
if (dropped.length) log(`No designs came back for: ${dropped.join('; ')}`)

return { ticket: a.ticket || null, element: a.element, level, rerun, agents, designsPerAgent, directions, designs, checks, dropped }
