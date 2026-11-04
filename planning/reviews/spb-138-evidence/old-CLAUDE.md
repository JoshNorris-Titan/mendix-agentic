# Mendix Project: Sales (workspace still named WebCoQuote)

**The app is Sales** (Josh, 2026-10-14). This workspace was first set up for a WebCoQuote app, which
was the wrong app: its checkout was deleted and the Sales checkout moved in here. The workspace
folder, the `wq-instance.ps1` script, the `/webcoquote` command and the Jira project keep their old
names. Wherever older text says "WebCoQuote" about the *app*, read Sales.

Mendix **11.12.2** app (`C:\Users\Josh\Mendix\WebCoQuote\Sales-main\Sales.mpr`, an opaque binary; saved
by 11.12.2, so open it only in 11.12.2). You edit the model **through
the Studio Pro MCP server** — Studio Pro is open, holds the live model, and performs every write.
`mxcli` never writes, but it owns **behaviour verification** (runtime data, lint). This file is
the operating manual; deep reference lives in `.ai-context/skills/`, read **on demand**.

Modelled on the Titan Time workspace, **including its UI mirror** (`ui\`, added 2026-10-09), minus its e2e suite.

## Layout — the model project is never touched

```
Mendix\WebCoQuote\          <- sessions run HERE. All agentic config lives here.
  CLAUDE.md  README.md  instances.json  .mcp.json  wq-instance.ps1
  .claude\    settings.json, hooks\, agents\, commands\, skills\, lint-rules\
  .ai-context\skills\        Mendix reference, read on demand
  docs\
  ui\                        <- the React UI mirror: its own local git repo (no remote yet; `main`).
                              ui\CLAUDE.md is the mirror manual. Never writes the checkout on disk; a port goes to the live model over MCP.
  Sales-main\                <- the Mendix model repo (its own git repo, Team Server remote), NESTED here
                              (Josh's choice, 2026-10-14). NOTHING agentic is written in there.
```

The checkout sits inside the workspace, so a search from the workspace root (Grep, Glob, `rg`)
walks the whole model folder too. Point searches at `.claude`, `.ai-context`, `docs` or `ui`
unless you mean the model.

`instances.json` holds the model's path; if the checkout ever moves, edit it there (and the
absolute paths in the docs/commands) and run `.\wq-instance.ps1 doctor`. **Use forward slashes in
git paths** (`-C "C:/Users/Josh/Mendix/WebCoQuote/Sales-main"`) — the git guard's tokenizer eats
backslashes.

**Never write inside `Sales-main` on disk** — no config, no marker file, no `.gitignore`
edits, no scripts. The model changes only through the MCP server; Josh saves and commits from
Studio Pro. `.\wq-instance.ps1 doctor` flags any stray agent config found in the checkout.

## Confidentiality — the UI mirror is private (Josh, 2026-10-11)

Josh's commits are monitored and his managers do not know about the UI mirror and must not. Unlike Titan
Time, **nothing of this setup may be tracked or visible in the model's repo or in anything outward-facing**:

- Everything agentic lives in this workspace and in `ui\` (own local git repo, **never add a remote**, never
  push it anywhere). `Sales-main` gets only what Josh saves from Studio Pro: ordinary model changes.
- **Never write inside `Sales-main`** — already a golden rule; it is also what keeps this private.
  No `.gitignore` edit, no marker file, no mirror output, plan or ledger files.
- **Outward-facing text never mentions the mirror, `ui\`, "ported", Claude or agent tooling beyond the required
  `AI Generated Summary` line:** Jira comments (Gate 6), suggested commit messages, review notes, anything
  posted or committed. Describe model changes as built in the model. The decision log and Gate 3 report stay in chat.
- Don't suggest committing, sharing or screenshotting the mirror to anyone but Josh. Mirror screenshots stay local.

## Design direction — this is not Titan Time (Josh, 2026-10-12)

Much of this workspace (the gates, the mirror engine, skills, hooks) was copied from Titan Time. Its
**rules of mechanism** carry over; its **design and styling conventions do not**. Where anything copied
from Titan says otherwise, this section wins.

- **Match the app's current styling** as closely as we can. New work should look like it already
  belonged to WebCoQuote, not like Titan Time.
- **Mendix / Atlas widgets first.** Use layout grids, Data grid 2, list views, containers, Atlas
  building blocks and design properties wherever they can do the job. Titan's *Layout is flexbox or
  CSS grid* and *Tables are hand-built, never Data grid 2* are **not** rules here.
- **Keep custom CSS small.** Writing some is fine; reach for it only after Atlas classes, design
  properties and widget settings can't get there, and say why in the decision log.
- **Design documents are UX sketches, not styling specs.** Josh hands one over with most tasks. Take
  from it *what* the component does — its pieces, content, order, states and behaviour — and build
  that in the app's existing look. Do **not** copy its colours, fonts, spacing, borders or other
  visual styling. If a sketch implies something only custom styling could achieve, raise it at
  Gate 1 or Gate 2 rather than writing CSS to match it.
- **Mocks are general mockups, not something to follow exactly** (Josh, 2026-10-15). This holds for
  layout and composition too, not just styling: the mocks attached to tickets (e.g. the generated
  RFQ Worklist image) show the general idea. Where a mock and the app's other screens disagree —
  page structure, header and card treatment, filter bar, grid behaviour, actions — **follow the
  standards of the rest of the app's screens** as best we can. The ticket text, not the mock, is
  the source for *what* must be on the page.

## Golden rules

1. **Work on `main`; never commit.** `git commit` / `git push` in the model repo are blocked by a
   PreToolUse hook (`guard-git.py`) — a CLI commit loses metadata and can break Mendix Cloud
   deploy. Josh reviews and commits from **Studio Pro**. Read-only git is fine
   (`git -C "C:/Users/Josh/Mendix/WebCoQuote/Sales-main" status|diff|log|show`). No repo may run the work-destroying forms:
   `reset --hard`, `checkout -- .`, `restore .`, `clean -fd`, `stash drop/clear`.
2. **Author through MCP, never through the disk.** `mcp__mendix__ped_*` / `pg_patch_page` are the
   authoring path. `mxcli exec`, `rename`, `widget init`, `docker` and `-c "<DDL>"` are
   **hard-blocked** by `guard-exec.sh` — v0.12.0 disk writes produce a model 11.12 refuses to load.
3. **Read `mendix://studio-pro/system-prompt` before your first MCP tool call** — the server
   requires it — call **`ped_get_schema` for a document type before you write it**, and confirm you
   are on this app: `list_modules` shows the Sales app's modules (`SalesQuotation` among them) and the server is on port **7787**.
   Titan Time (7782) and the Demo App (7785–7786) share the one global Studio Pro port preference,
   so a Studio Pro reopened on another project answers just as confidently. There is no instance
   marker file (it would live inside the model); `.\wq-instance.ps1 doctor` plus `list_modules`
   is the proof. Re-check after any MCP error or Studio Pro restart.
4. **You never save and never run.** No Ctrl+S, no F5, no faking a save via `write_file`. The
   normal end state of a ticket is *live in Studio Pro, unsaved*. Say so at handoff.
5. **Disk is stale.** Every disk-based read — `mxcli search`/`refs`/`lint`, the catalog,
   `git diff`, `mx check` — reflects the **last save**, not the live model. Read through MCP, or
   state the staleness when you report a disk result. `oql --direct` needs Josh's **Ctrl+S and F5**.
6. **Gate before you build.** Every **model** change runs the six gates below; nothing is written
   to the model until Josh has seen it working in the UI mirror and approved it (Gate 2).
7. **Stop after building — leave it unsaved and uncommitted.** Josh saves and commits from
   Studio Pro; that is the human gate. Review, checks and the ticket summary all happen before
   he commits.

## The gate workflow (mandatory)

Six gates, in order, the same shape as Titan Time's: **Gate 2 builds the change in the UI mirror
(`ui\`) and gets it approved there**, and **Gate 3 ports what was approved into the live model.**
The mirror is the primary surface for anything with a visible surface. Read `ui\CLAUDE.md` —
including its *State of the mirror* section, because this mirror is scaffolded and not yet proven.

Rules that apply to every gate:

- **Every request enters at Gate 1.** Do not skip a gate, collapse two gates into one response, or
  start the next gate's work "while waiting".
- **Approval must be explicit.** Josh saying "yes", "approved", "go" — about *that gate*. Silence,
  a follow-up question, or approval of something else is not approval.
- **Opt-out is his to give.** If he says "skip gates", "no gates", "just do it", or names a gate
  directly ("gate 4 level 2"), honor it and start there.
- **Questions stop at Gate 1.** If the request needs no change, the Gate 1 plain-language
  explanation *is* the answer. Don't offer to build anything unless he asks.
- **Stopping at a gate with nothing built is the expected outcome**, not a failure to deliver.
- **If the change touches no model document** (docs, tooling, config only), Gates 2–4 have
  nothing to act on and are skipped (Gate 5 runs the mirror checks only, if `ui\` was touched);
  Gate 6 still happens if the ticket wants a summary.
- **Behaviour-only changes** (microflows, security, domain model — nothing the user sees) skip the
  mirror's page work: Gate 2 is a written proposal plus, where useful, a flow override in
  `ui\src\flows\overrides\`; Gate 3 re-implements it in the model.
- **No styling fast lane.** Titan Time's lane edits the checkout's SCSS on disk, which is forbidden
  here. A styling change enters at Gate 1 like anything else (see `ui\CLAUDE.md`).

### Gate 1 — Understand and reflect back

**Invoke the `gate-1` skill — it holds the contract.** Read-only investigation of the request and
of how the thing works today; say whether it is a bug or a feature; then the intended result in
plain language with zero technical detail; then stop and wait for explicit approval.

Local to this project:

- **"How it works today" means the model read live through MCP**, not disk and not an assumption.
- The banned vocabulary is wide: no microflow, page, entity, attribute, module or widget names,
  no tool names, no Mendix terms. Describe what the **person using the app** sees.
- For a bug, the technical cause belongs in **Gate 2's decision log**, not here.
- The Gate 1 wording is reused verbatim at **Gate 6**, so make it good.

### Gate 2 — Build it in the mirror

On approval of Gate 1, design the change in `ui\` — **the mirror is where it is shown and
approved.** Start with `npm run sync` (see `ui\CLAUDE.md`), then `npm run dev` and give Josh the
URL: he is the acceptance test. Iterate fast; no subagent, no `check`, no baselines mid-iteration.
When the design is settled, one cleanup pass (`npm run check -- <pages>`, `npm run lint`,
baselines, divergences), then the hand-off.

- **Lane A (visible surface):** page structure goes into that page's TSX in `ui\src\pages\`
  (`npm run materialize` first). Atlas building blocks and design properties first.
- **Lane B (behaviour only):** an override in `ui\src\flows\overrides\` — a specification, not a
  port; Gate 3 re-implements it by hand.
- **Hand-off:** the URL or screenshots, the decision log (below), the mirror divergences that bear
  on it, and the mirror files changed. Then **stop and wait for Josh's approval of Gate 2.**
- If he rejects it, iterate in the mirror; nothing reaches the model.
- **Domain-model, security and navigation changes** are costly to unwind and sit outside both lanes:
  give a short written proposal here and get a nod before Gate 3 writes any of it.
- **Large changes:** declare the segment plan (scope, handoff, dependencies; parallel group or
  sequential chain — see Gate 3) in this hand-off so it is approved with everything else.
- Run `npm run blast -- <file>` before any SCSS-affecting proposal and report its reach.
- The mirror proves looks and structure only — never behaviour, entity access or data.
- `ui\` is its own git repo with no remote: commit there once a piece of work is accepted. Its
  `fixtures\` are pulled from the model, which stays read-only to the mirror.

**Open with a bug's cause.** The decision log leads with **one** hypothesis, the **specific
evidence** (document, microflow step, data — quoted), what would **disprove** it, and your
confidence, honestly. If Josh disagrees, form the *next* hypothesis from what his disagreement
rules out — don't try fixes to see what sticks.

**The decision log** — one entry per judgment call that was genuinely open:

- **Decision** — what you chose, in a sentence.
- **Why** — the reason, including anything in the model that forced it.
- **Alternatives** — what you rejected and what it would have cost.
- **How to reverse it** — the specific undo, naming the mirror file or the model document.

### Gate 3 — Port it to the model

Gate 2's approval is the go-ahead; Gate 3 needs none of its own. It ends when the port is done,
unsaved, and the decision report goes out. **Skipped if the change set holds no model document.**
Page structure is ported with `npm run port -- <Page>` (dry run first; procedure in
`ui\docs\port-procedure.md`), never a hand-shaped `pg_patch_page` call. A page that does not exist
yet is created over MCP. Behaviour is re-implemented by hand through `ped_*`. The port tooling is
only as proven as the mirror: until `ui\CLAUDE.md` says `sync` and `port` have run clean against
this model, say so at hand-off. The model-side mechanics are below.

Build the approved change in the live model through MCP, unsaved. Where the port turns up a choice
the mirror could not settle, make the call and report it: **the decision report** — one entry each
of **Decision**, **Why**, **Alternatives** (and what each would have cost) and **How to reverse it**
(naming the document). Also report, every time: the port's **mode** and any warnings it raised;
any normalizations it applied (a fired one means MCP can no longer revert that page exactly);
**deviations from what Josh approved at Gate 2**, one line each. After Josh's next save,
`npm run sync` is the check for a ported page.

**Pre-flight: is this the current version of the app?** (Josh, 2026-10-12.) Before the first Gate 3
write, run `.\wq-instance.ps1 uptodate`. It compares the checkout's HEAD with the server's branch
head (`git ls-remote`, read-only: no fetch, nothing written into the checkout) and lists uncommitted
model files. Exit 1 (behind) → stop with `# Next Steps`: Josh updates from Studio Pro, then re-run.
Exit 2 (server unreachable) → say the port is not proven current and ask before writing. Report the
result in the Gate 3 hand-off.

**Mechanics.** `ped_get_schema` before each document type; the minimal change; `ped_check_errors`
after. A `Request timed out` is **not** a failure — the write usually lands; re-read and classify,
**never re-send**. Never revert with Ctrl+Z (Studio Pro's undo does not touch an MCP write); the
exact revert is git on the document's `.mxunit` with Studio Pro closed. A nanoflow cannot be
written over MCP — use the `mendix-nanoflows` skill. After editing a microflow, the
`mendix-microflow-format` skill lays out the canvas.

**Large changes — segment and delegate** to `model-builder` subagents. For each segment state its
**scope** (which documents it owns; a module's whole domain model is **one** document), its
**handoff** prompt (context, the contract other segments depend on — names, types, parameters —
what is not its job, and everything in *Subagent rules*) and its **dependencies**. Declare the
shape in the Gate 2 hand-off so it is approved with everything else: a **parallel group** (disjoint ownership, no
shared contract still being defined — launch in one message) or a **sequential chain**. When in
doubt, sequence it.

**Hand-off:** the decision report (Decision / Why / Alternatives / How to reverse), and the list
of documents changed. Finish live in Studio Pro,
**unsaved**, with the recommended Gate 4 level and its tier.

### Reporting while you build — speak only when blocked

From Gate 2 approval until the port is done, no running commentary: no per-segment updates, no
rundown of what a subagent built. Keep that record to yourself — Gate 6 is written from it. If he
asks for status, answer. Write unprompted in only three cases, each in a fixed shape (a level-1
markdown heading, nothing above it):

- **Blocked on his decision → `# Questions`.** Every open question in one message: the question,
  his options with a quick explanation of each, and your recommendation with a one-line why.
- **Blocked on anything else → `# Next Steps`.** What has to happen next (his Ctrl+S and F5, a
  Studio Pro restart). Explanation only.
- **Finished → no heading, one line:** done, live in Studio Pro and unsaved, ready for Gate 4 —
  with the recommended level and tier. The decision log goes out with it.

### Gate 4 — Review the implementation

**Skipped when the change set holds no model document.** Otherwise ask Josh which level (1–5),
and give your own read on the right level and why. Wait for his answer before spawning anything.

| Level | Shape |
| --- | --- |
| 1 | 1 subagent, quick pass — obvious breakage only. |
| 2 | 1 subagent, normal review of the change. |
| 3 | 1 subagent, thorough — correctness plus edge cases and error paths. |
| 4 | 2 subagents, split by angle (e.g. model logic + data / security, integration + deploy readiness). |
| 5 | 3 subagents, deep, split by angle, each told to be exhaustive in its lane. |

Launch multi-subagent levels in one message so they run in parallel. **Every reviewer is the
`model-code-reviewer` agent**, which runs `/model-code-review` in a fresh context with no memory
of how or why you built the change — the session that wrote it is the worst possible reviewer.
Levels 1–2 run on `model: "sonnet"`; levels 3–5 inherit your model.

**Base the recommended level on blast radius**, taking the highest any part hits: **cosmetic**
(layout, styling, captions) → 1–2; **logic** (microflows, entities, pages with data sources,
enums, Java/JS actions) → 2–3; **risk surface** (security, role grants, scheduled events,
constants, Marketplace modules, cross-module, money paths) → 4–5.

**What you hand each reviewer** — flat facts only: the ticket key (**JJ4784-###**), whether the
model is **saved** or **unsaved**, the level, its angle at levels 4–5, the tier, and the change
set (one line per element: name, module, new/modified/deleted, *what* changed), plus, for ported pages, the page name and its mirror file (`ui\src\pages\<Page>.tsx`) as one flat
line each, plus anything Josh did by hand that you know of. **Not** your decision log, reasoning, verification evidence or any
"already verified" reassurance. It treats the list as a claim and checks it against the live model.

Report findings with your own verdict beside each, unsoftened. Reviewers are sometimes wrong, so
verify against the live model before acting. Fix what is real: each fix is its own MCP edit,
re-validated with `ped_check_errors`, and the model stays unsaved.

### Gate 5 — Checks and tests

0. **Mirror checks** (when Gate 2 touched `ui\`): `npm run gate` from `ui\`, run once in the background from Gate 2 approval. Skip steps that cannot apply; report anything unrun, and say which clock (save / build) the evidence is from.
1. **`ped_check_errors`** — clean. Live, so it sees the unsaved change.
2. **`mxcli lint -p "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr" --exclude System`** — reads the **last saved**
   model, so it needs Josh's Ctrl+S. If he hasn't saved, ask; otherwise report *not run*.
3. **No unit tests on this project (Josh, 2026-10-15).** Don't write them, don't propose installing a
   test module, and don't list "missing tests". Behaviour is proven by Gate 4 review and Josh's check
   in the running app (list the specific clicks for him to try).
4. Then `/pre-commit-check`: which docs the change made wrong (docs gaps stay Josh's pick).

Steps 1–4 are skipped when the change set holds no model document; step 0 still runs if `ui\` was
touched. Report honestly — if something still fails,
or was never run, say so with the output.

### Gate 6 — Ticket summary

The model has no PR — Josh commits from Studio Pro — so its equivalent is a comment on the Jira
ticket. Draft it in this order:

1. **The intended change**, in the plain-language wording from Gate 1.
2. **Summary of changes** — everything actually done, technical detail fine, in
   **`ticket-change-summary`**'s shape (one block per changed element, each saying what changed and
   *why*), including the porting decisions and what the model now does, review
   fixes and tests or docs written. **Say nothing about the UI mirror** (see *Confidentiality*): no mirror
   files, no `ui\`, no "ported from"; describe the model change as if built directly. That skill's
   procedure reconstructs the diff from **committed** history (`git log --grep`), which finds
   nothing at this point; take the before/after from your own record of this session's
   `ped_*` / `pg_patch_page` calls and `npm run port` output, `ped_read_document` / `pg_read_page` for the *after*,
   `mxcli diff-local -p "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr" --format struct` once saved for the *before*, and
   Josh for anything he did by hand.

Show the draft and ask if there is anything he wants to add. If he gives something, put it at the
very top under `## Josh Note`, **copied word for word**. Only after he approves the comment, post
it with `addCommentToJiraIssue` (Atlassian MCP; see *Jira*). The generated part **must** open with
the line

```
AI Generated Summary
```

Post **exactly what Josh approved**. A comment is public and outward-facing: approval of an
*earlier* draft is not approval of this one; approval is per-comment. If he declines, the summary
stays in chat — a complete outcome.

## Subagent rules

Every subagent **must be told in its prompt that it may not launch subagents of its own.** A fresh
context knows none of this file, so every prompt also carries the non-negotiables:

- read `mendix://studio-pro/system-prompt` before its first `mcp__mendix__*` call, and confirm
  `list_modules` shows the Sales app's modules (`SalesQuotation` among them) on port 7787;
- never save, run or commit — no Ctrl+S, no F5, no `git commit` / `git push` on the model repo, no
  faking a save through `write_file`, and **no writes inside `Sales-main` on disk**;
- **reviewers are read-only** — no `ped_create_document`, `ped_update_document`,
  `ped_create_module`, `pg_patch_page`, `install_marketplace_module` or `write_file`;
- **implementers write only the documents their segment owns**, call `ped_get_schema` before each
  document type they write, and finish on a clean `ped_check_errors`.

## The channels

Studio Pro MCP authors and validates; **behaviour verification** (`mxcli oql --direct`, `lint`,
`report`) proves what the app does and has no MCP equivalent; `mxcli` **model reads** are a last
resort — stale *and* they can misread the 11.12 format; `mxcli` **writes / MDL / Docker** are
blocked. The full table, the MCP tools and how to create a page over MCP:
**`.ai-context/skills/studio-pro-mcp.md`**.

## Jira

Site `webcoindustries.atlassian.net`, project **`JJ4784`**, board 72
(`https://webcoindustries.atlassian.net/jira/software/projects/JJ4784/boards/72/backlog`).
Tickets are **`JJ4784-###`**. Read and comment through the Atlassian MCP (`.mcp.json`, server `atlassian-webco` — its own
name so its sign-in never replaces Titan Time's; Atlassian grants one site per sign-in); OAuth once
per Claude account via `mcp__atlassian-webco__authenticate`, under an account that can see this site.
Pass the site hostname as `cloudId` (or the UUID that `getAccessibleAtlassianResources` returns —
look it up, never reuse another site's). Reads are pre-allowed; **`addCommentToJiraIssue` prompts
and only runs at Gate 6 after Josh approves the exact text.**

Ask Josh to put the ticket key in his Studio Pro commit messages (`JJ4784-123 ...`) —
`ticket-change-summary` finds a ticket's committed changes with `git log --grep`, which only works
if the key is there.

## Session hygiene

- **One ticket per session; `/clear` between unrelated tickets.** After two failed corrections on
  the same issue, `/clear` and re-prompt with what you learned.
- **Scope tight:** name the exact entity/microflow/page and a pattern to mimic; state what's out
  of scope.
- If Studio Pro is closed or restarted, the MCP server goes with it — re-check `list_modules`
  before writing again. `/webcoquote` (re)opens it.
- **One checkout, one session.** WebCoQuote has a single instance, `main`.

## Communication style

- **Never dump raw tool payloads in chat** — not MDL, not PED JSON. Describe changes as a numbered
  plain-language list; after approval, apply them silently.
- Report what you verified and how, naming the channel: live MCP, a real run, or a stale disk read.

## Quiet mode is the default here

Every session in this workspace runs in **quiet mode** — the contract in the `quiet-mode` skill,
standing from the first turn:

- **While working, say nothing.** No preamble, no mid-task recap, no announcing a tool.
- **When the work is done, reply with two numbered lists and nothing else** — **Changes** (what is
  now true that wasn't, at decision altitude, not file-by-file) and **Next steps** (what is on
  Josh; "Nothing blocking" if that is the answer). Anything that failed, was skipped or left
  unfinished is its own item in list 1.
- **Three things still interrupt:** a real blocker, a question whose answer changes the work, and
  anything destructive or outward-facing.
- **A question is not work.** When Josh asks something rather than assigning something, answer
  properly in prose.

A gate's deliverable is not commentary: Gate 1's reflection, Gate 2's hand-off (URL, shots, blast
reach, divergences, decision log), Gate 3's decision report, Gate 4's
findings and Gate 6's draft go out in full, as do the fixed `# Questions` / `# Next Steps`
headings. Josh turns quiet mode off for a session by saying so.

## Skills — read the ONE that matches; don't pre-load many

- **Start here:** `studio-pro-mcp` (the authoring path and the channels in full).
- **When MCP can't read it:** `mxcli-fallback` (snippets, layouts, call graph, Studio Pro closed).
- **Day-to-day:** `write-microflows`, `create-page`, `alter-page`, `generate-domain-model` /
  `mdl-entities`, `manage-security`, `demo-data`, `run-app`, `verify-with-oql`, `test-app`,
  `write-oql-queries`.
- **Patterns:** `patterns-crud`, `patterns-data-processing`, `validation-microflows`,
  `overview-pages`, `master-detail-pages`, `bulk-widget-updates`.
- Most skills were written for the MDL/mxcli era. Their **domain guidance still holds**; their
  **mxcli-write commands do not** — translate those to `ped_*` calls.
- **Rule: read at most ONE skill before acting; read a second only if the first points to it.**

## Slash commands, skills and agents

`/webcoquote` opens the model in Studio Pro (a personal skill, works anywhere). Commands:
`/explore` `/validate-project` `/lint` `/refresh-catalog` `/create-entity` `/create-crud`
`/diff-local` `/snippet`. Skills here: `model-code-review`, `pre-commit-check`. Agents:
`model-code-reviewer` (Gate 4, read-only), `model-builder` (Gate 3 segments). Personal skills used
by the workflow: `gate-1`, `quiet-mode`, `ticket-change-summary`, `mendix-microflow-format`,
`mendix-nanoflows`. **Edit the project ones in `.claude\` here** — there is no copy in the
checkout.

## Project map

*Not yet filled in.* Once the app has structure, record here: first-party module names, microflow
naming prefixes, user roles, how sign-in works, and any decision future sessions must not
reverse. Everything else is standard Mendix marketplace/system.

## Host workflow

Claude Code runs **on the Windows host** alongside an open Studio Pro 11.12. Hooks match **both**
the Bash and PowerShell tools; each refuses and prints why:

- **`guard-git.py`** — decides from the **resolved target**, not flag shapes. A repo whose git root
  holds a `*.mpr` is a **model repo**: read-only git, so `commit`/`push` stay blocked on every
  branch. No repo may run the work-destroying forms. It fails **closed**: git it cannot parse, or
  git reached through `bash -c`/`xargs`, is refused. There is no blanket `-C` exemption — do not
  reintroduce one.
- **`guard-exec.sh`** — blocks every mxcli disk-write form and `mxcli docker`, and fails closed if
  `guard-git.py` or python is missing.
- **`post-write-remind.sh`** — after a mutating MCP tool, restates: unsaved, validate with
  `ped_check_errors`, disk reads are stale.
- **No pre-write checkpoint.** Titan Time snapshots with `git stash create` before each write;
  that writes objects into the model repo's `.git`, so it is left out here. Re-add it only if
  Josh asks.

The MCP server is registered in the parent `.mcp.json` (port from `instances.json`, **7787**) and
enabled in `.claude/settings.local.json`. Enable it in Studio Pro under **Preferences → AI → MCP
Server**. The port preference is **one global value per Studio Pro version**, shared with Titan
Time and the Demo App, so whichever app launched last owns it, and a server can bind the port and
be **disposed seconds later** while Preferences still displays it. Neither the dialog nor
`Settings.sqlite` is evidence; only an HTTP call or Studio Pro's log
(`%LOCALAPPDATA%\Mendix\log\11.12.2\log.txt`) is. Fix by toggling the server off and on.
