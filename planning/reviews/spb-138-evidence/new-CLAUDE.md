# WebCoQuote (the Sales app): project rules

The mendix-agentic suite provides the gates and the general rules; this file holds WebCoQuote's own
rules, and they win wherever they differ from the suite.

**The app is Sales** (Josh, 2026-10-14). This workspace was first set up for a WebCoQuote app, which
was the wrong app: its checkout was deleted and the Sales checkout moved in here. The workspace
folder, the `wq-instance.ps1` script and the Jira project keep their old names. Wherever older text
says "WebCoQuote" about the *app*, read Sales.

## The app

- Mendix **11.12.2** app, `Sales-main\Sales.mpr` (saved by 11.12.2, so open it only in 11.12.2).
  `SalesQuotation` is the first-party module; roles are Administrator, SalesAssociate, Manager,
  Purchasing (planned) and Anonymous.
- Tickets are **`JJ4784-###`** on `webcoindustries.atlassian.net`, board 72. The Atlassian
  connector here is `atlassian-webco`, its own name so its sign-in never replaces Titan Time's
  (Atlassian grants one site per sign-in). Sign in once per Claude account with
  `mcp__atlassian-webco__authenticate`, under an account that can see this site.
- **Project map: not yet filled in.** Once the app has structure, record here: microflow naming
  prefixes, how sign-in works, and any decision future sessions must not reverse.

## Layout: the model project is never touched

```
Mendix\WebCoQuote\          <- sessions run HERE. All agentic config lives here.
  CLAUDE.md  README.md  instances.json  .mcp.json  wq-instance.ps1
  .claude\    mendix-project.json, settings.json, hooks\, skills\, lint-rules\
  .ai-context\skills\        Mendix reference, read on demand
  docs\
  ui\                        <- the React UI mirror: its own local git repo, no remote. ui\CLAUDE.md is its manual.
  Sales-main\                <- the Mendix model repo (Team Server remote), nested here. NOTHING agentic goes in.
```

- **Never write inside `Sales-main` on disk**: no config, no marker file, no `.gitignore` edit, no
  scripts, no mirror output, plan or ledger files. The model changes only over the Studio Pro
  connection. This is also what keeps the mirror private. One exception, Josh's (2026-11-04,
  SPB-138): the suite's restore point before each model write (`git stash create`) adds a snapshot
  object to `Sales-main\.git`. It is never committed or pushed and nobody else sees it; it isn't a
  breach of this rule.
- **Before the first connection call of a session, read `mendix://studio-pro/system-prompt`** (the
  server requires it), and `ped_get_schema` before writing a document type you haven't written yet.
- The checkout sits inside the workspace, so a search from the workspace root walks the whole model
  folder too. Point searches at `.claude`, `.ai-context`, `docs` or `ui` unless you mean the model.
- One checkout, `main`, on MCP port **7787**. Titan Time (7782) and the Demo App (7785–7786) share
  Studio Pro's one global port setting, so a Studio Pro reopened on another project answers just as
  confidently; the suite refuses the first write until the connection serves this app. Only an HTTP
  call or Studio Pro's log (`%LOCALAPPDATA%\Mendix\log\11.12.2\log.txt`) proves the server is up,
  never the Preferences dialog; toggling the server off and on fixes a disposed one.
- **The mirror's dev server runs on port 5180**: `npm run dev -- --port 5180 --strictPort` from `ui\`,
  so it never takes Titan Time's 5173–5174. Give Josh `http://localhost:5180/...` URLs; `screen-demo`
  records that port.
- **`ui\CLAUDE.md` is the suite's engine manual, written for every project; where it differs from
  this file, this file wins:** its gate numbers are the suite's (its Gate 3 is WebCoQuote's Gate 2,
  its Gate 4 is Gate 3, its Gate 6 is Gate 5); its *Building pages* rules against layout grids and
  Data grid 2 don't apply here (see *Design direction*); its dev-server port is 5180 here, not 5173;
  and commits in `ui\` go through without asking (`git.freeRepos`; still never a remote). This
  mirror's own notes, divergences and state are in `ui\DIVERGENCES.md`.
- **WebCoQuote's own tools that stay for now**, until the suite's versions ship: the `screen-demo`
  skill (it records the mirror, SPB-128), the `pre-commit-check` skill (SPB-129), the
  `guard-exec.sh` hook (SPB-131) and the `post-port-remind.sh` hook (SPB-151). Where a gate below
  names `screen-demo` or `pre-commit-check`, it means WebCoQuote's copy, not `mendix-agentic:`'s.
- **mxcli never writes.** `guard-exec.sh` blocks every mxcli disk-write form and `mxcli docker`
  (11.12 refuses to load a model they write). mxcli reads are a last resort: they show the last save
  and can misread 11.12. Mendix reference for the MDL era is in `.ai-context\skills\`: read at most
  one before acting, and translate its mxcli-write commands to connection calls.

## Confidentiality: the UI mirror is private (Josh, 2026-10-11)

Josh's commits are monitored and his managers do not know about the UI mirror and must not.
**Nothing of this setup may be tracked or visible in the model's repo or in anything outward-facing.**

- Everything agentic lives in this workspace and in `ui\` (own local git repo: **never add a
  remote**, never push it anywhere). `Sales-main` gets only what Josh saves from Studio Pro.
- **Outward-facing text never mentions the mirror, `ui\`, "ported", Claude or agent tooling beyond
  the required `AI Generated Summary` line:** Jira comments (Gate 6), suggested commit messages,
  review notes, anything posted or committed. Describe model changes as built in the model. The
  decision log and Gate 3 report stay in chat. (`outward.forbid` makes the suite refuse a Jira write
  that breaks this; the rule covers more than the suite can check.)
- Don't suggest committing, sharing or screenshotting the mirror to anyone but Josh. Mirror
  screenshots and recordings stay local.

## Design direction: this is not Titan Time (Josh, 2026-10-12)

Much of this workspace was copied from Titan Time. Its rules of mechanism carry over; its design and
styling conventions do not. Where anything says otherwise, this section wins.

- **Match the app's current styling** as closely as we can. New work should look like it already
  belonged to the app, not like Titan Time.
- **Mendix / Atlas widgets first.** Layout grids, Data grid 2, list views, containers, Atlas building
  blocks and design properties wherever they can do the job. Titan's *Layout is flexbox or CSS grid*
  and *Tables are hand-built, never Data grid 2* are **not** rules here.
- **Keep custom CSS small.** Reach for it only after Atlas classes, design properties and widget
  settings can't get there, and say why in the decision log.
- **Design documents are UX sketches, not styling specs.** Take from one *what* the component does
  (its pieces, content, order, states and behaviour) and build that in the app's existing look. Don't
  copy its colours, fonts, spacing or borders. If a sketch implies something only custom styling could
  achieve, raise it at Gate 1 or Gate 2 rather than writing CSS to match it.
- **Mocks are general mockups, not something to follow exactly** (Josh, 2026-10-15), for layout and
  composition too. Where a mock and the app's other screens disagree, follow the rest of the app's
  screens. The ticket text, not the mock, is the source for *what* must be on the page.

## Saving and running (Studio Pro 11.12.2)

Overrides the suite wherever it has Claude save, start or restart the app.

- **Claude never saves and never runs.** Ctrl+S and F5 are Josh's; no faking a save through
  `write_file`. A write stays in Studio Pro's memory until his Ctrl+S, so the normal end state of a
  build is *live in Studio Pro, unsaved*: say so at hand-off.
- Anything that reads disk (mxcli, `git diff`, the catalog, `npm run sync`, `oql --direct`) shows the
  last save and needs his Ctrl+S (and F5 for `oql --direct`). Ask for them under `# Next Steps`, or
  state the staleness when you report a disk result.

## The gates

WebCoQuote's gate names, mapped in `.claude\mendix-project.json`: **Gate 1** understand, **Gate 2**
the mirror, **Gate 3** build, **Gate 4** review, **Gate 5** verify, **Gate 6** summary. There is no
plan stop: Gate 1's approval is the go-ahead, and the change built in the mirror is the proposal.

### Gate 1

`mendix-agentic:gate-1-understand`. "How it works today" is the model read live. The person in the
plain language is someone using the Sales app. For a bug, the technical cause goes in Gate 2's
decision log. The Gate 1 wording is reused word for word at Gate 6, so make it good.

### Gate 2: build it in the mirror

`mendix-agentic:gate-3-mirror`, with these differences. Read `ui\CLAUDE.md` first.

- **Make the call and write it down.** Where a plan would have asked a question, build the design
  you'd recommend and put the other in the decision log. Stop and ask only when building the wrong
  one would be expensive to undo.
- **The decision log** goes with every Gate 2. One entry per genuinely open call: **Decision**,
  **Why** (including what in the model forced it), **Alternatives** (and their cost), **How to
  reverse it** (naming the mirror file or the model document). For a bug it leads with one
  hypothesis, the specific evidence for it (quoted), what would disprove it, and an honest
  confidence; if Josh disagrees, form the next hypothesis from what his disagreement rules out.
- **Behaviour-only changes** (microflows, security, domain model, nothing the user sees): Gate 2 is a
  written proposal plus, where useful, a flow override in `ui\src\flows\overrides\`.
- **What the mirror can't show:** domain-model, security and navigation changes get a short written
  proposal and a nod before Gate 3 writes any of them.
- **No styling fast lane.** It edits the checkout's SCSS on disk, which is forbidden here. A styling
  change enters at Gate 1 like anything else and is built in the mirror.
- **Run `npm run blast -- <file>` before any SCSS-affecting proposal** and report its reach.
- **Large changes:** declare the segment plan (scope, handoff, dependencies; a parallel group or a
  sequential chain) in the hand-off so it is approved with everything else.
- **Hand Josh** what the suite lists, plus the decision log, the mirror divergences that bear on it,
  the mirror files changed and, once the design has settled, a `screen-demo` recording of the mirror.
- Commit to `ui\` once a piece of work is accepted (it is in `git.freeRepos`; it never gets a remote).

### Gate 3: build

`mendix-agentic:gate-4-build`. **Skipped when the change set holds no model document.** Page
structure is ported with `npm run port -- <Page>` (dry run first; procedure in
`ui\docs\port-procedure.md`), never a hand-shaped `pg_patch_page` call; a page that doesn't exist yet
is created over the connection; behaviour is re-implemented by hand. Also report every time: the
port's mode and any warnings it raised, any normalizations it applied, and deviations from what Josh
approved at Gate 2, one line each. After Josh's next save, `npm run sync` is the check for a ported
page.

### Gate 4: review

`mendix-agentic:gate-5-review`, with `mendix-agentic:model-reviewer`. **Skipped when the change set
holds no model document.** Every reviewer brief also carries, as project rules, the *Layout*,
*Confidentiality* and *Design direction* sections of this file, plus, for ported pages, the page
name and its mirror file (`ui\src\pages\<Page>.tsx`) as one flat line each. **No recording of the
local app closes this gate**: WebCoQuote's recordings are of the mirror (Gate 2).

### Gate 5: verify

`mendix-agentic:gate-6-verify`, with these differences:

- **Mirror checks first** when Gate 2 touched `ui\`: `npm run gate` from `ui\`, started once in the
  background at Gate 2's approval.
- **Lint** (`node "<suite>/skills/lint-toolkit/scripts/lint-register.mjs" --command` prints the
  command) reads the last save: if Josh hasn't saved, ask; otherwise report NOT RUN.
- **No unit tests on this project (Josh, 2026-10-15).** Don't write them, don't propose installing a
  test module, and don't list "missing tests". Behaviour is proven by the Gate 4 review and Josh's
  check in the running app: list the specific clicks for him to try.
- **Claude doesn't look at the changed screens in the local app** (it never runs it); they were
  approved in the mirror at Gate 2.
- Then WebCoQuote's `pre-commit-check`: which docs the change made wrong (doc gaps stay Josh's pick),
  lint checked against `docs\lint-register.md`, and the suite's secrets check (its check S).

### Gate 6: summary

`mendix-agentic:gate-7-summary`. **Say nothing about the UI mirror** (see *Confidentiality*): no
mirror files, no `ui\`, no "ported from"; describe the model change as if built directly. Ask Josh to
put the ticket key first in his Studio Pro commit message, so a later summary can find the commit.

## How to report

Never dump raw tool payloads in chat (no PED JSON, no MDL): describe changes as a numbered
plain-language list. Report what you verified and how, naming the channel: a live read over the
connection, a real run, or a stale disk read. In quiet mode, finish with two numbered lists,
**Changes** and **Next steps**.
