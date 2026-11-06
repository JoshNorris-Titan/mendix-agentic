export const meta = {
  name: 'design-options',
  description: 'Gate 2: 3-5 agents each design a genuinely different take on one UI element; returns the designs for the main session to put on a comparison page',
  whenToUse: 'Called by the design-options skill while a plan is being discussed. The script cannot write files: the main session saves the result and builds the page with the skill build script.',
  phases: [
    { title: 'Directions', detail: 'one agent proposes distinct directions, skipped when the main session supplies them' },
    { title: 'Design', detail: 'one agent per direction, plus an optional mockup of today' },
    { title: 'Check', detail: "one agent per design checks it against the project's screen rules (the starter's only for a starter-style project)" },
  ],
}

// args: {
//   ticket?: string, element: string, brief: string,
//   mustDo?: string[], constraints?: string[], readFirst?: string[],
//   projectFacts?: string,         // what `node lib/settings.mjs review` prints in the workspace, word for word
//   tokensCss?: string,            // the project's :root token block (its theme module's _tokens.scss)
//   count?: 3-5 (default 4), directions?: string[] (3-5; overrides count), today?: boolean (default true)
// }
// Returns { ticket, element, directions, today, options: [{ id, direction, design, check }], dropped }.

const a = args || {}
if (!a.element || !a.brief) throw new Error('design-options: element and brief are required')
const LETTERS = ['A', 'B', 'C', 'D', 'E']
const list = x => (Array.isArray(x) ? x.filter(s => typeof s === 'string' && s.trim()) : [])
const given = list(a.directions)
if (given.length && (given.length < 3 || given.length > 5)) throw new Error('design-options: directions must list 3 to 5 items')
const count = given.length || Math.min(5, Math.max(3, Number(a.count) || 4))
const wantToday = a.today !== false

const DEFAULT_TOKENS = `:root {
  --app-space-1: 4px; --app-space-2: 8px; --app-space-4: 16px; --app-space-6: 24px;
  --app-text: #1f2328; --app-text-muted: #59636e; --app-surface: #ffffff;
  --app-border: #d1d9e0; --app-brand: #0b5cad; --app-danger: #b42318;
  --app-focus: 0 0 0 3px rgb(11 92 173 / 45%); --app-radius: 6px;
}`
const tokens = (a.tokensCss && String(a.tokensCss).trim()) || DEFAULT_TOKENS

const CONTEXT = [
  `Ticket: ${a.ticket || '(none)'}`,
  `UI element under discussion: ${a.element}`,
  ``,
  `What is being discussed:`,
  a.brief,
  list(a.mustDo).length ? `\nWhat a good design must do:\n- ${list(a.mustDo).join('\n- ')}` : '',
  list(a.constraints).length ? `\nAlready decided in the plan (do not reopen):\n- ${list(a.constraints).join('\n- ')}` : '',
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
- Colours, spacing and radius come only from the project's tokens (below). No raw colours in a rule. No inline styles in the real build.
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
  (facts ? `\n\nProject facts:\n${facts}` : '') +
  `\n\nProject tokens (the mockup uses these through var(), as the real build would):\n${tokens}`

const CHECK_BREAKS = starter === true
  ? `Atlas use, inline styles, raw colours, ${standard ? '' : 'a layout grid or table widget, '}unbounded lists, default Save buttons, anything needing a snippet, layout or nanoflow, contrast below AA (work it out from the token values), unlabelled inputs, colour-only status, keyboard dead ends, CSS selectors without the prefix, script reaching outside root`
  : `anything the project's own rule files forbid (name the file and the rule), anything needing a snippet, layout or nanoflow, contrast below AA (work it out from the token values), unlabelled inputs, colour-only status, keyboard dead ends, CSS selectors without the prefix, script reaching outside root` +
    (starter === false ? `. Do not report a starter-only rule (Atlas, layout grid, table widget, holder object, default Save buttons) unless the project's own rules say it` : `. The starter-only rules count only when the House style line says starter`) +
    (standard ? `. Standard Mendix mode is on: a Data grid 2 or another stock or Marketplace widget is never a break`
      : starter === null ? `. If the project facts have a "Widgets: standard Mendix mode" line, a Data grid 2, layout grid, table widget or another stock or Marketplace widget is never a break` : '')

function outputRules(prefix) {
  return `Output contract:
- markup: an HTML fragment showing the element inside enough of its screen to judge it, with realistic sample data. It is placed inside <div class="app-screen ${prefix}">. Use real buttons, inputs and labels so it is clickable and keyboard-usable. Classes only, no style attributes.
- css: every selector starts with ".${prefix}". Use the project tokens through var(--app-...). The mockup shows the app's own look; do not restyle it for dark mode. If it needs width, set min-width on ".${prefix}" (at most 960px); the page scrolls it sideways.
- script: plain browser JavaScript, the body of function(root), where root is that div. Touch only elements inside root: no globals, no network, no storage, no endless timers. Use "" if the mockup needs no behaviour.
- Do not write, create or change any file, and do not call any write tool on the app. Read only.`
}

phase('Directions')
let directions = given.map(d => ({ name: d, idea: d }))
if (!directions.length) {
  const res = await agent(
    `${CONTEXT}\n\n${RULES}\n\nPropose exactly ${count} genuinely different design directions for this element. ` +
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
            type: 'array', minItems: count, maxItems: count,
            items: { type: 'object', required: ['name', 'idea'], properties: { name: { type: 'string' }, idea: { type: 'string' } } },
          },
        },
      },
    }
  )
  if (!res || !Array.isArray(res.directions)) throw new Error('design-options: the directions agent returned nothing')
  directions = res.directions
}
log(`Directions: ${directions.map((d, i) => `${LETTERS[i]} ${d.name}`).join(' | ')}`)

const strArr = { type: 'array', items: { type: 'string' } }
const DESIGN_SCHEMA = {
  type: 'object',
  required: ['title', 'summary', 'markup', 'css', 'script', 'good', 'watchOut', 'size', 'buildNotes', 'newClasses', 'a11y'],
  properties: {
    title: { type: 'string', description: '2 to 6 plain words' },
    summary: { type: 'string', description: 'One or two plain sentences: what the person sees and does' },
    markup: { type: 'string', description: 'HTML fragment for the working mockup; no script, style, html or body tags' },
    css: { type: 'string', description: 'CSS for the mockup; every selector starts with the given prefix class' },
    script: { type: 'string', description: 'Body of function(root) that makes the mockup work; empty string if none' },
    good: strArr,
    watchOut: strArr,
    size: { type: 'string', description: 'Small, Medium or Large, then one sentence on what has to be built' },
    buildNotes: { type: 'array', items: { type: 'string' }, description: 'How it is built in Mendix: containers and their classes, holder attributes, conditional visibility, which ACT_/DS_ flows' },
    newClasses: { type: 'array', items: { type: 'string' }, description: 'Theme classes the build would add to the theme module' },
    a11y: { type: 'array', items: { type: 'string' }, description: 'How it meets WCAG 2.2 AA: keyboard path, labels, contrast, focus' },
  },
}

function designPrompt(item) {
  if (item.kind === 'today') {
    return `${CONTEXT}\n\n${RULES}\n\n` +
      `Draw how this element looks and behaves TODAY, before any change, as a working mockup, so it can sit beside the options as a baseline. ` +
      `Base it on what you can read (the files above; the live model through the read-only mendix tools if they are connected). If something cannot be read, draw your best reading and say so in watchOut.\n\n` +
      outputRules('opt-today') +
      `\nFor this baseline: title "Today"; good = what works now; watchOut = what is wrong now; size = "n/a"; buildNotes, newClasses and a11y may be empty.`
  }
  const others = directions.filter((_, j) => j !== item.index).map(d => d.name).join('; ')
  return `${CONTEXT}\n\n${RULES}\n\n` +
    `Your direction (${LETTERS[item.index]}): ${item.d.name}. ${item.d.idea}\n` +
    `Other agents are designing: ${others}. Keep yours clearly different from those.\n\n` +
    `Design this direction properly: the real content and wording a user would see, the states that matter (empty, error, the busy case with many rows), and how a first-time user finds it. ` +
    `Be candid in watchOut; a weakness you name now is cheaper than one found after the build.\n\n` +
    outputRules(`opt-${LETTERS[item.index].toLowerCase()}`)
}

const CHECK_SCHEMA = {
  type: 'object',
  required: ['verdict', 'issues'],
  properties: {
    verdict: { type: 'string', enum: ['ok', 'issues'] },
    issues: {
      type: 'array',
      items: {
        type: 'object', required: ['rule', 'detail'],
        properties: { rule: { type: 'string' }, detail: { type: 'string' } },
      },
    },
  },
}

const items = [
  ...(wantToday ? [{ kind: 'today' }] : []),
  ...directions.map((d, index) => ({ kind: 'option', d, index })),
]

phase('Design')
const results = await pipeline(
  items,
  item => agent(designPrompt(item), {
    phase: 'Design',
    label: item.kind === 'today' ? 'today' : `${LETTERS[item.index]} ${item.d.name}`,
    schema: DESIGN_SCHEMA,
  }),
  (design, item) => {
    if (!design) return null
    if (item.kind === 'today') return { design, check: null }
    return agent(
      `${RULES}\n\nCheck this proposed design for "${a.element}" against the screen rules above. ` +
        `Report only real breaks: ${CHECK_BREAKS}. ` +
        `Also report a build note the Studio Pro connection could not carry out. Do not judge taste. Read only; write nothing.\n\nDesign:\n${JSON.stringify(design)}`,
      { phase: 'Check', label: `check ${LETTERS[item.index]}`, schema: CHECK_SCHEMA, effort: 'medium' }
    ).then(check => ({ design, check }))
  }
)

let today = null
const options = []
const dropped = []
items.forEach((item, i) => {
  const r = results[i]
  if (item.kind === 'today') { today = r ? r.design : null; return }
  const id = LETTERS[item.index]
  if (!r) { dropped.push(`${id} ${item.d.name}`); return }
  options.push({ id, direction: item.d, design: r.design, check: r.check || { verdict: 'not run', issues: [] } })
})
if (dropped.length) log(`No design came back for: ${dropped.join('; ')}`)
if (wantToday && !today) log('The baseline "today" mockup did not come back')

return { ticket: a.ticket || null, element: a.element, directions, today, options, dropped }
