# Mendix Project: Titan Time

Mendix **11.12.2** timesheet → multi-stage approval → export app. You edit the model
(`Titan Timee.mpr`, an opaque binary) **through the Studio Pro MCP server** — Studio Pro is
open, holds the live model, and performs every write. `mxcli` never writes, but it still owns
all **behaviour verification** (E2E, runtime data, lint).
This file is the operating manual; deep reference lives in `.ai-context/skills/`, read **on
demand**.

## Golden rules

1. **Work on `main`; never commit.** Changes go directly on `main`, but NEVER `git commit` or
   `git push` — denied in settings and blocked by a PreToolUse hook, because a CLI commit loses
   metadata and can break Mendix Cloud deploy. Josh reviews and commits from **Studio Pro**. This
   is the **model repo only**: `..\tests` and `..\ui` are separate repos where you commit, push
   and open PRs freely.
2. **Author through MCP, never through the disk.** `mcp__mendix__ped_*` / `pg_patch_page` are
   the authoring path. `mxcli exec`, `rename`, `widget init`, `docker` and `-c "<DDL>"` are
   **hard-blocked** by `guard-exec.sh` — v0.12.0 disk writes produce a model 11.12 refuses to load.
3. **Read `mendix://studio-pro/system-prompt` before your first MCP tool call** — the server
   requires it — call **`ped_get_schema` for a document type before you write it**, and confirm
   the instance marker (`read_file("/theme/web/_instance-id.scss")` → `// instance: main`).
   `list_modules` alone does not prove which checkout you hold.
4. **You never save and never run.** No Ctrl+S, no F5, no faking a save via `write_file`.
   The normal end state of a ticket is *live in Studio Pro, unsaved*. Say so at handoff.
5. **Disk is stale.** Every disk-based read — `mxcli search`/`refs`/`lint`, the catalog,
   `git diff`, `mx check` — reflects the **last save**, not the live model. Either read through
   MCP, or state the staleness when you report a disk result. `oql --direct` needs Josh's
   **Ctrl+S and F5** first; **`playwright` must never point at the local F5 app** (different user
   accounts entirely — see *Tests*), so a model change reaches it only once saved, committed
   **and deployed**.
6. **Gate before you build.** Every **model** change runs the six gates below; nothing is written
   to the model until Josh has seen it working in the UI mirror and approved it (Gate 2). There is
   no separate plan gate — the build is the proposal.
7. **Stop after building — leave it unsaved and uncommitted.** Josh saves and commits from Studio
   Pro; that is the human gate. Review (*Gate 4*) and tests and lint (*Gate 5*) happen before he
   commits; the dev evidence (*Gate 6*) after his commit reaches cloud dev.

## The gate workflow (mandatory)

All work in this project runs through **six** gates, in order. Restructured 2026-09-16, when the
mirror became the primary surface: **the old plan gate is gone.** Gate 2 now *builds* the change in
the UI mirror and reports the decisions it made, so Josh reviews a working app instead of a
document. Porting to the model is **Gate 3**; review is **Gate 4**, tests and lint **Gate 5**, the
dev evidence **Gate 6** (it replaced the Jira ticket summary on 2026-11-02).

Rules that apply to every gate:

- **Every request enters at Gate 1.** Do not skip a gate, collapse two gates into one
  response, or start the next gate's work "while waiting".
- **Approval must be explicit.** Josh saying "yes", "approved", "go" — about *that
  gate*. Silence, a follow-up question, or approval of something else is not approval.
- **Opt-out is his to give.** If he says "skip gates", "no gates", "just do it", or
  names a gate directly ("gate 4 level 2"), honor it and start there. He has given one
  standing opt-out already: a **test-only e2e fix**, and the `/e2e-autofix` loop, run without
  gates — see *Tests*.
- **Questions stop at Gate 1.** If the request turns out to need no change, the
  Gate 1 plain-language explanation *is* the answer. Stop there; don't offer to build
  anything unless he asks.
- **Stopping at a gate with nothing built is the expected outcome**, not a failure to deliver.
- **Gate 2 replaced the plan, not the thinking.** Deciding what to build is still the hard part;
  what changed is that you express the decision as a working change plus a short decision log
  instead of as a document he has to imagine. If you genuinely cannot choose between two designs
  without him, build the one you would recommend and put the other in the decision log — do not
  stop and ask unless building the wrong one would be expensive to undo.

### When the model change-set is empty, Gates 3 and 4 are skipped — not scaled down

A change that touches no model document has nothing for them to act on. Gate 3's own text says
**SCSS needs no porting**; Gate 4 would spawn a fresh reviewer to do "a live read-back of each
changed element" over an empty set; and Gate 5's model half — `ped_check_errors`, `mxcli lint`, the
unit tests — reads the `.mpr` and has never read a stylesheet, so it is skipped too and Gate 5 is
the mirror's own checks. Gate 6 still happens: the styling is proven on dev like anything else.

This is the **styling fast lane**, defined in full in `..\ui\CLAUDE.md` — read it there, and do not
re-derive it from here.

> **Entry:** the change touches only `..\main\themesource\**\*.scss` and `..\main\theme\web\*.scss`,
> and nothing else.
> **Tripwire:** the moment it needs a page's TSX, a widget name, a design property, a caption, or
> any model document, it leaves the fast lane and enters the gates at Gate 1. No exceptions, no
> "while I'm here."

---

### Gate 1 — Understand and reflect back

**Invoke the `gate-1` skill — it holds the contract.** Read-only investigation of both the
request and how the thing works today; say whether it is a bug or a feature; then the intended
result in plain language with zero technical detail; then stop and wait for explicit approval.
The skill is shared with the other gated repos, so the one gate they all run has one definition.

Local to this repo:

- **"How it works today" means the model read live through MCP**, not disk and not an
  assumption. Disk is stale — see *Non-negotiables*.
- The banned vocabulary is wider here: no microflow, page, entity, attribute, module or widget
  names, no tool names, no Mendix terms at all.
- The plain language describes **the person using the app** — consultant, project manager, HR,
  Titan Manager or customer.
- For a bug, the technical cause belongs in **Gate 2's decision log**, not here.
- The Gate 1 wording is reused verbatim at **Gate 6**, as the opening of the evidence doc, so make
  it good.

---

### Gate 2 — Build it in the mirror

On approval of Gate 1, **build the change in `..\ui` and hand Josh a running app.** The build is the
proposal. Where a plan would have asked a question, make the call, build it, and write the decision
down.

**Nothing is written to the Mendix model at this gate.** The one thing that does reach disk is
**SCSS**, which by Josh's standing choice is edited directly in the checkout (`themesource/**`,
`theme/web/*.scss`) so the dev server can hot-swap it. Say so at handoff, every time, and name the
files: it is the one part of a change that is on disk before Gate 4 ever sees it.

**Open with a bug's cause.** For a bug, the decision log leads with **one** hypothesis, the
**specific evidence** for it (document, microflow step, data — quoted, not paraphrased), what would
**disprove** it, and your confidence, honestly. "Most likely of three" is a useful answer; false
certainty isn't. If Josh disagrees, form the *next* hypothesis from what his disagreement rules
out — don't start trying fixes to see what sticks.

**Before you build, prove the mirror is current.** `npm run sync` in `..\ui` is the one command that
answers it — freshness against the last save, pages, flows, fixtures and registries, and what is
already pending locally. Do not trust `stale` alone: it compares widget names and classes only, and
has reported IN SYNC while the fixtures were hours behind the model and `flows:check` was failing.
A pull needs Josh's **Ctrl+S**; regenerating flows needs his **F5** as well, because flow code is
read from the last build.

**Start the mirror if it is not running:** `npm run dev` in `..\ui`.

**Run `blast` before any theme edit** and report which other pages the rule reaches. A change that
touches sixty pages is a different conversation from one that touches this page.

#### Lane A — the change has a visible surface

A page, a layout, styling, a caption, a widget's placement.

- **Page structure** goes into that page's TSX in `ui/src/pages/`, library components only. Since
  2026-09-19 most pages have **no** TSX — they are rendered from their model fixture by
  `ui/src/pages/render.tsx` — so Lane A's first step is `npm run materialize -- <Page> --why "…"`,
  which writes the file and is not itself a change (the page renders identically either side of it).
  `npm run dematerialize -- <Page>` is the inverse, once the edit has been ported. Details:
  `ui\CLAUDE.md`.
- **Styling** goes into the checkout's SCSS, as above.
- If the page has no sample data for the case you are changing, add it — that is part of this gate.

#### Lane B — the change is behaviour only

A microflow, a nanoflow, a computed value, a status transition. **Build and exercise it in the
mirror too** — Josh's standing choice, 2026-09-16.

The mirror generates the app's flows as TypeScript from the last build, byte-verified by
`flows:check`, so the *current* behaviour in the mirror is provably the model's. The proposal goes
in `ui/src/flows/overrides/` — a first-priority tier the registry resolves ahead of the generated
flow (`ui/src/flows/overrides/index.ts`). Write the override, register it, and drive it: through the
app in `npm run dev` for anything that reaches a screen, and through the flow runner for anything
that does not. Show the before/after — what objects changed, what the client would have been told,
which sub-flows ran.

Two things to be straight about every time:

- **The override is a specification, not a port.** There is no reverse translator for microflows;
  at Gate 3 it is re-implemented by hand in Studio Pro. That is a real per-change cost and it is
  the price of reviewing behaviour here.
- **The mirror is not the app.** No Mendix runtime, no server, no entity access, no real async.
  Commit event handlers don't run, `Log message` is a no-op, constants are build defaults, and Java
  actions cannot run at all. Name the ones that bear on *this* change.

**What is still out of both lanes:** the domain model, security and entity access, navigation
documents, and scheduled events. The mirror cannot represent a change to those, so they get a short
written proposal at this gate instead — say so in one line rather than passing over it in silence,
and expect Josh to overrule that if he disagrees.

#### The decision log

Every Gate 2 carries one. It is the thing that replaced the plan, so it is not optional, and it is
not a summary of what you built. One entry per judgment call, in this shape:

- **Decision** — what you chose, in a sentence.
- **Why** — the reason, including anything in the model that forced it.
- **Alternatives** — what you rejected and what it would have cost.
- **Reversibility** — cheap to change later, or baked in.

Keep it to the calls that were genuinely open. A decision with no alternative is not a decision.

#### What you hand him

This is the one place the no-commentary rule does not apply, because the gate's whole deliverable is
something to look at:

- the command to see it (`npm run dev`), with the page, role, width and case to pick;
- `shot`s of the affected pages and `npm run diff -- --reference` against the committed baselines,
  so an unintended change elsewhere shows up without being looked for;
- `blast`'s reach for any theme edit;
- the decision log;
- one line on anything the mirror cannot show for this change (`ui/DIVERGENCES.md`), so he is not
  approving a screenshot that hides the part that matters.
- **a `screen-demo` recording** — a short captioned video of the path through the change in the
  mirror, one per role it touches, saved privately under `Desktop\artifacts\recordings\titan-time\`
  and opened for him (the `screen-demo` skill; added 2026-10-26 from WebCoQuote and mendix-starter).
  Recorded once the design loop has settled, never between iterations. Skipped, in one line, when
  nothing a user sees changes — that change is then proven on dev at Gate 6 instead. **The mirror
  only** — the starter's version records the real app, which this repo forbids (see *Tests*); the
  library refuses anything but this workspace's mirror.

**If he rejects it, iterate in the mirror**, not in the model. That is the point of the gate: a
design round trip costs a page reload, not a model edit, a save and a rebuild.

Then stop and wait for approval.

#### Large changes — segment and delegate

For anything large, break the Gate 2 build into **segmented sections**, each a self-contained piece
a subagent can execute, and keep this session on dispatch and verification. For each segment state:

- **Scope** — exactly what changes, and which files or model documents it owns. Ownership is per
  document, and a module's whole domain model — every entity, attribute and association in it — is
  **one** document.
- **Handoff** — the prompt the subagent receives: the context it needs, the contract it must honor
  (entity, attribute and association names and types; microflow names, parameters and return types;
  page names and parameters; enumeration values other segments depend on), what is explicitly not
  its job, and everything in *Subagent rules* — including that it may not launch subagents of its
  own.
- **Dependencies** — which segments must finish first.

Then declare the **execution shape** and get it approved with everything else: a **parallel group**
(disjoint ownership, no shared contract still being defined — launch in a single message) or a
**sequential chain** (one defines what the next consumes — launch, verify, then launch the next).
When in doubt, sequence it.

---

### Gate 3 — Port it to the model

Gate 2's approval is the go-ahead. Gate 3 needs no approval of its own: it ends when the port is
done, unsaved, and the decision report goes out. **If the change set holds no model document, this
gate is skipped entirely** — see *When the model change-set is empty*.

**SCSS needs no porting** — the edit is already in the checkout and rides into Josh's next Studio
Pro commit. Name the files again here.

**Page structure is ported by `npm run port`, never by hand** and never by a `pg_patch_page` call
you shaped yourself. It exists because several ways a page write can go wrong are **silent**: the
tool returns *patched successfully* and `ped_check_errors` stays clean while data is gone. **The
whole procedure is `..\ui\docs\port-procedure.md` — read it before you run `port`**, including the
dry run, the two modes, the five pre-flight refusals, the sixth refusal raised before them (an
INTERPRETED page has no TSX to port, so `port` stops at the command line and names the way past it),
the edits that cannot be ported at all, and the one page refused for every MCP write. Every one of those refusals is re-derived by the tool on
each run and printed with its reason, so **trust its refusal over any list written down here**.

Two of its rules are about *your* behaviour rather than the tool's, so they live here too:

- **A `Request timed out` is NOT a failure.** The MCP server gives up at 30 s; the write lands
  anyway (a 291 KB page takes ~50 s). `port` re-reads and classifies the page EDITED / ORIGINAL /
  NEITHER. **Never re-send a write because it timed out.**
- **On failure, revert — and never with Ctrl+Z.** Studio Pro's undo does not touch an MCP write
  (proven: the page stayed edited through Ctrl+Z and Ctrl+Y). `port` reverts from its ledger; when
  that is not byte-exact the exact revert is **git** — close Studio Pro, `git checkout` the page's
  `.mxunit` (the command is printed), reopen.

**Behaviour is re-implemented by hand**, through the normal MCP authoring path — `ped_get_schema`,
then `ped_create_document` / `ped_update_document`, then `ped_check_errors`. The Gate 2 override is
the specification; read it, don't re-derive the design. A nanoflow cannot be written over MCP at
all — use the `mendix-nanoflows` skill. Once Josh has saved and pressed F5, `npm run flows:generate`
regenerates that flow from the build; a difference between it and the approved override is a
porting error, not a mirror one.

**The decision report.** Porting turns up choices the mirror could not settle — a Mendix construct
with two reasonable shapes, a name that collides, an activity the override expressed in a way the
model cannot. **Make the call, then report it.** One entry each:

- **Decision** — what you did.
- **Why** — what forced it.
- **Alternatives** — what you rejected, and what each would have cost.
- **How to reverse it** — the specific undo, naming the document.

This is the gate's deliverable and it is not optional. A silent porting choice is the failure mode
this gate exists to prevent.

Also report, every time, without being asked:

- the port's **mode** (op-by-op or root replace) and why, and any warnings it raised;
- the **two sanctioned normalizations** if they fired — design-property key order, and a newly
  stored parameter mapping — and that a fired W6 means MCP can no longer revert this page exactly;
- that a root replace's ledger is coarser — the whole page's before-value as one entry instead of
  one per changed property: safer to undo, a real loss of audit granularity;
- **deviations from what Josh approved at Gate 2**, one line each.

**Verify the port against what he approved.** `port --apply` already proves the written page is
byte-identical to what it sent and that `ped_check_errors` gained nothing. After Josh's next save,
`npm run sync` is the check for that page, and a fresh pull plus `reconcile` proves it exactly.

**When the port is done, stop — leave it unsaved and uncommitted,** and send the decision report
with the one-line *finished* message: live in Studio Pro, unsaved, ready for Gate 4, with your
recommended level and its blast-radius tier.

---

### Reporting while you build — speak only when blocked

From Gate 2 approval until the port is done, Josh does **not** want running commentary: no
per-agent or per-segment updates, no "segment 2 finished", no rundown of what a subagent
built or what verification showed. Keep that record to yourself — Gate 4's change list and
Gate 6's evidence doc are written from it.
If he asks for status, answer him; this rule covers updates he did not ask for. It does not
touch Gate 2's own deliverable — the shots, the diff, the `blast` reach and the decision log — nor
Gate 3's decision report. Those are what he approves and they stay in full.

Write to him in only three cases, each in a fixed shape. The heading is a level-1 markdown
heading, `# Questions` or `# Next Steps`, which the Claude Code terminal renders bold and
underlined (markdown has no underline syntax of its own). Nothing goes above the heading.

- **Blocked on his decision → `# Questions`.** Every open question in one message, not one
  at a time. For each: the question in a sentence, his options with a quick explanation of
  each, and your recommendation with a one-line why.
- **Blocked on anything else → `# Next Steps`.** What has to happen next for the work to move
  (his Ctrl+S and F5, a Studio Pro restart, a design that turned out wrong). If there is more
  than one way forward, explain each option. Explanation only.
- **Finished → no heading, one line:** done, live in Studio Pro and unsaved, ready for
  Gate 4 — with your recommended Gate 4 level and its blast-radius tier. At Gate 3 the decision
  report goes out with it.

If both kinds of block are open, send both headings, `# Questions` first.

---

### Gate 4 — Review the implementation

**Skipped entirely when the change set holds no model document** — see *When the model change-set
is empty*. Otherwise, when the build is done, **ask Josh which level (1–5), and give your own read
on the right level and why.** Wait for his answer before spawning anything.

| Level | Shape |
| --- | --- |
| 1 | 1 subagent, quick pass — obvious breakage only. |
| 2 | 1 subagent, normal review of the change. |
| 3 | 1 subagent, thorough — correctness plus edge cases and error paths. |
| 4 | 2 subagents, split by angle (e.g. model logic + data / security, integration + deploy readiness). |
| 5 | 3 subagents, deep and detailed, split by angle (e.g. logic + data / security + access / callers, e2e selectors + deploy readiness), each told to be exhaustive in its lane. |

Launch multi-subagent levels in a single message so they run in parallel.

**Every reviewer is the `model-code-reviewer` agent** (`.claude/agents/model-code-reviewer.md`),
which runs `/model-code-review`: `/code-review` on the text files that have a readable diff, a
live read-and-checklist pass over the changed model elements (`.mxunit` is binary, so a
diff-based reviewer sees nothing), repo hygiene, and what the change needs to work anywhere but
this machine. It starts with a fresh context and no memory of how or why you built the change,
which is the point — the session that wrote the change is the worst possible reviewer of it.
Levels 1–2 run it on **`model: "sonnet"`**; levels 3–5 inherit your model.

**Base your recommended level on blast radius**, using the tiers from `/model-code-review`'s
triage, and take the highest any part of the change hits:

- **cosmetic** — page layout, styling, design properties, captions, widget renames; no
  microflow, entity, security, constant or data source → level 1–2;
- **logic** — microflows, nanoflows, entities, pages with data sources, enums, Java/JS
  actions → level 2–3;
- **risk surface** — security, module-role grants, scheduled events, email types, constants,
  Marketplace modules, cross-module, money paths → level 4–5.

**What you hand each reviewer.** Its context is empty, and for *unsaved* model work your own
record of this session's `ped_*` / `pg_patch_page` calls is the only thing that knows what
changed — nothing on disk does. So the prompt must carry, as flat facts:
- the ticket ID (**TT-###**), the instance (`main` — the only one since 2026-09-15), and whether
  the model is **saved** or **unsaved**;
- **the level**, its angle at levels 4–5, and the blast-radius tier from the list above;
- the change set — one line per element: name, module, new / modified / deleted, and *what*
  changed in it;
- anything Josh did by hand in Studio Pro that you know about.

And it must **not** carry your decision log, your reasoning, your verification evidence, or any
"already verified" reassurance. Give it the facts and let it find its own. It is told to treat
the list as a claim, check every element against the live model, and look past the list for
what you forgot to mention.

Report findings with your own verdict on each — show each finding as the reviewer wrote it,
unsoftened, with your verdict beside it. Reviewers are sometimes wrong, so verify against the
live model before acting. Fix what is real: each fix is its own MCP edit, re-validated with
`ped_check_errors`, and the model stays unsaved.

### Gate 5 — Tests and lint

First, confirm nothing broke. There is no CI for the model, so this is the local equivalent.
**Steps 1–3 read the `.mpr` and are skipped when the change set holds no model document** — see
*When the model change-set is empty*; the mirror's own checks are then the whole of this gate.

1. **`ped_check_errors`** — clean. Live, so it sees the unsaved change.
2. **`mxcli lint -p "Titan Timee.mpr"`** — reads the **last saved** model, so it needs Josh's
   Ctrl+S first. If he hasn't saved, ask; otherwise report it as not run. Fix every finding on
   an element this change touched.
3. **Unit tests** (`Core` → `995. Unit Tests`) — need the app running with the change in it,
   so Josh's **Ctrl+S and F5**. Run them as `/pre-commit-check` → *Running the suite*
   describes, and read the result from the database, not the `tests` count.
4. **e2e** — cannot say anything about this change until it is saved, committed **and
   deployed**, and never runs against the local F5 app (see *Tests*). At this gate the specs
   are swept, not run.

Then run `/pre-commit-check`'s find steps — Check M, then A (the unit tests and e2e specs the
change invalidated) and B (the docs it made wrong). Fix everything that broke.

Then look for test opportunities on the new work and **write unit tests without asking** —
this overrides the skill's "Josh picks" for Step D. They go in `Core` → `995. Unit Tests` under
that skill's Step D rules (above all, no blind test). Docs gaps (Step E) are still his pick.
Re-run after adding: new unit tests need another Ctrl+S and F5, so ask for it.

**Gate 5 never adds e2e specs** (Josh, 2026-10-30). The suite was cut from 159 steps to the core
journey — sign-in, entering and submitting time, PM and customer approval, HR processing and
export, and the customer-link and isolation security checks — because every ticket adding its own
specs grew it past the point it could be kept green. At this gate the e2e work is only: fix a
**kept** spec the change made BROKEN or STALE, on a fresh branch in the e2e repo. A behaviour no
spec covers is a unit test if it can be one, and otherwise a line in the report — never a new
spec. A new e2e spec is written only when Josh asks for one by name. A fixed spec cannot go green
until the change is deployed, so say so.

Report results honestly — if something still fails, or was never run, say so with the output.

### Gate 6 — Dev evidence

**No Jira comment** (Josh, 2026-11-02). This project no longer posts a ticket summary to Jira: never
call `addCommentToJiraIssue` to summarise a ticket, and never offer to. Gate 6 instead proves the
change on cloud dev once it is deployed and leaves a reviewer one document to point at. It needs no
approval of its own and posts nothing anywhere.

1. **Wait for the dev deploy.** After Josh commits and pushes from Studio Pro, the build reaches
   `titantime100-development.mendixcloud.com` (a push to main deploys it, or he starts the deploy).
   Prove it from the Deploy API, not from a guess: Development must be **Running** a `ModelVersion`
   that carries the commit's short hash (`2.0.119.695d882a` is commit `695d882a`) or a later one
   (key and calls: memory *mendix-deploy-api-key*, `check-logs`). Watch it with a background poll;
   never sleep in the foreground. If the session may end first, leave a project memory naming the
   ticket, the commit and that its dev evidence is pending.
2. **Gather the evidence** — the `screen-demo` skill → *Dev evidence*: a dev recording when a person
   would see the change, otherwise the log line, the data, the email or the screen state that shows
   it working, captured where a reviewer can see it.
3. **Write the evidence doc** in the ticket's recordings folder, `Desktop\artifacts\recordings\
   titan-time\<ticket>\EVIDENCE.md`, in the shape `screen-demo` gives, and open it for Josh. It opens
   with the Gate 1 wording; it names the build and commit it was checked on, says what each piece of
   evidence shows, and states plainly anything that could not be shown on dev and what will.
4. **If the ticket also changed the e2e repo**, that PR's description opens with the Gate 1 wording,
   then what changed in the e2e repo; the PR is created only after Josh approves that description.

`ticket-change-summary` still exists for when Josh asks what changed for a ticket; Gate 6 does not
run it.

## Subagent rules

Every subagent — plan reviewers, segment implementers, code reviewers — **must be
told in its prompt that it may not launch subagents of its own.** Nesting is not
allowed at any gate. (`model-code-reviewer` has no Agent tool, so it cannot anyway.)

A fresh context knows none of this file, so every subagent prompt also carries the project's
non-negotiables:

- read `mendix://studio-pro/system-prompt` before its first `mcp__mendix__*` call, and confirm
  `read_file("/theme/web/_instance-id.scss")` names the same instance this session is on;
- never save, run or commit — no Ctrl+S, no F5, no `git commit` / `git push` on the model repo,
  no faking a save through `write_file`;
- **reviewers are read-only** — no `ped_create_document`, `ped_update_document`,
  `ped_create_module`, `pg_patch_page`, `install_marketplace_module` or `write_file`;
- **implementers write only the documents their segment owns**, call `ped_get_schema` before
  each document type they write, and finish on a clean `ped_check_errors`.

## The four channels

Studio Pro MCP authors and validates; **behaviour verification** proves what the app does and has
**no MCP equivalent** — `mxcli`'s `oql --direct`, `lint` and `report`, plus the e2e suite, which is
driven by `..\tests\run-tests.sh` and `playwright-cli`, **not** by `mxcli playwright verify` (a
Windows-only binary that could never run in CI; it was replaced, and the `mxcli` mentions left in
some spec headers are stale prose, not live usage); `mxcli` **model reads** are a last resort —
stale *and* they silently misread 11.12.2 — for full-text `search`, the call graph and what
`pg_read_page` cannot see; `mxcli` **writes / MDL / Docker** are blocked.
The full table, the 17 MCP tools, the read gaps, how to create a page over MCP and why the two
`mxcli` halves differ: **`.ai-context/skills/studio-pro-mcp.md`**.

## Tests

The e2e suite is a **separate GitHub repo** (`JoshNorris-Titan/titan-time-e2e`) and since
2026-09-08 it lives **outside this checkout** at `C:\Users\Josh\Mendix\Titan Time\tests`. **Its
`CLAUDE.md` is the manual for all of it** — layout, `run-tests.sh`, login, selectors, fixtures,
the `/e2e-autofix` watch loop and its rails. Read it there; nothing about the model repo's rules
carries into that repo. Five things bear on *this* manual:

- **A relative `tests/…` path resolves to nothing here.** Use the absolute path and address git
  explicitly: `git -C "C:/Users/Josh/Mendix/Titan Time/tests" …`. A bare `git` from the project
  root is the **model** repo, where commit and push are blocked by a hook.
- **You may commit, push and open PRs in the e2e repo.** Cut a small branch from `origin/main`
  (`fetch` first — the checkout is routinely several commits behind, and other sessions leave it on
  their branches), then `gh pr create --repo JoshNorris-Titan/titan-time-e2e`.
- **NEVER run this suite against Josh's local F5 app.** Its user accounts are completely different,
  so a local run is not a weaker test but a meaningless one — and it still **writes**, deleting the
  e2e consultants' timesheets, assignments, *and since 2026-09-06 the projects those were on*, then
  provisioning them again. Always pass an explicit deployed `--base-url` (cloud dev,
  `titantime100-development.mendixcloud.com`). The wrapper `.claude/tools/e2e-local.sh` is the
  one thing that rejects a local target, and it works again since 2026-10-08 (it finds the suite
  and credentials at `..\tests`). `run-tests.sh` itself has **no** such guard, so a run started
  straight from `tests\` is checked by nothing but you.
- **Selectors are a model-side contract.** The suite selects on `.mx-name-*` only, which Mendix
  generates from a widget's *Name*. Auto-generated names (`textBox1`, `dataView2`) renumber as pages
  are edited, so **name every widget you create explicitly** — that is the model's half of the
  bargain, and it is fixed in Studio Pro, not in a spec.
- **Which path a failure takes is a gate decision.** Investigate first and prove the cause against
  the *running* app; most failures in this suite have been test defects wearing a product bug's
  clothes. **A fix entirely inside the e2e repo runs with no gates** (the standing opt-out) — fix,
  verify, commit, push, PR, report. **A failure pointing at the Mendix model enters the gates at
  Gate 1**, like any other model change. If you genuinely cannot tell which it is, that is a
  model-side answer: Gate 1.

The e2e repo is not on Teamserver, and this repo's `/tests/` gitignore entry is now a no-op. The
**e2e role-account credentials** are in the archived `FINDINGS.md` at
`C:\Users\Josh\titan-agentic-config\archive\plans-2026-07-30\`.

## UI mirror (`..\ui`)

A separate React app and its own repo (`JoshNorris-Titan/titan-time-ui`) at
`C:\Users\Josh\Mendix\Titan Time\ui`, where commit and push are free. **`..\ui\CLAUDE.md` is its
manual** — the commands, the URLs, the two lanes, the hazards, the styling fast lane — and
`ui/README.md` and `ui/DIVERGENCES.md` behind it. Read it there rather than from a summary here.
What it means for *this* manual:

- **It is Gate 2.** Every change is built and approved there before anything is written to the
  model. A page edit is ported back by `npm run port` (Gate 3); **never** by a hand-shaped
  `pg_patch_page`.
- **The trust boundary.** The mirror is authoritative for **styling and proposed structure**, and
  since 2026-09-16 it is where a **behaviour proposal** is built and shown. It is never
  authoritative for what the app *does*: behaviour is simulated from the last build's model against
  a mock store, with no Mendix runtime, server or entity access. Prove behaviour in the app — unit
  tests in `Core` → *995. Unit Tests*, e2e against a deployed environment — never there.
- **Design edits go straight into this checkout's SCSS** (Josh's standing choice), so they are on
  disk before review sees them: **name the edited files at handoff, every time.** The mirror's own
  code never writes to a checkout — `assertNotRealCheckout` refuses any folder with a `.mpr` in it
  or above it.
- **Run `npm run sync` first, always**, and `npm run blast` before any theme edit.

## Session hygiene
- **One ticket per session; `/clear` between unrelated tickets.** Quality degrades as context
  fills. After two failed corrections on the same issue, `/clear` and re-prompt with what you
  learned — don't grind in a polluted context.
- **Scope tight:** name the exact entity/microflow/page and a pattern to mimic; state what's
  out of scope.
- If Studio Pro is closed or restarted, the MCP server goes with it — re-check `list_modules`
  **and the instance marker** before writing again.
- **One checkout, one session.** Since 2026-09-15 Titan Time has a single instance, `main`
  (`/main` opens it). There is no spare to fall back on: `main2` and `main3` were retired that
  day and their folders and `/main2` and `/main3` skills have since been deleted — never recreate
  or point a tool at them. If a piece of work genuinely
  needs a scratch checkout (an experiment that will dirty the model), ask Josh rather than
  improvising one: `..\tt-instance.ps1 new` creates one properly, and only one same-branch checkout
  may ever author model changes.

## Communication style
- **Never dump raw tool payloads in chat** — not MDL, not PED JSON. Describe changes as a
  numbered plain-language list; after approval, apply them silently. Show the raw form only if
  explicitly asked.
- Report what you verified and how, naming the channel the evidence came from: live MCP,
  the verification harness (a real run), or a stale/degraded disk read.

## Skills — read the ONE that matches; don't pre-load many
- **Start here:** `studio-pro-mcp` (the authoring path, and the four channels in full).
- **When MCP can't read it:** `mxcli-fallback` (snippets, layouts, call graph, Studio Pro closed).
- **Day-to-day:** `write-microflows`, `create-page`, `alter-page`, `generate-domain-model`
  / `mdl-entities`, `manage-security`, `demo-data`, `run-app`, `verify-with-oql`, `test-app`,
  `write-oql-queries`.
- **Patterns:** `patterns-crud`, `patterns-data-processing`, `validation-microflows`,
  `overview-pages`, `master-detail-pages`, `bulk-widget-updates`.
- **Java actions:** `java-actions`. `Main` has three hand-written ones — `Create_Token`,
  `SendEmail`, `ZipFileDocuments`; everything else under `javasource/` is marketplace or
  generated proxy code.
- Most skills were written for the MDL/mxcli era. Their **domain guidance still holds**
  (naming, patterns, Mendix semantics); their **mxcli-write commands do not** — translate those
  to `ped_*` calls. The server's own `read_skill` / `search_mendix_knowledge_base` are the
  Mendix-official second opinion.
- **Rule: read at most ONE skill before acting; read a second only if the first points to it.**
  If a skill you expect is missing, check
  `C:\Users\Josh\titan-agentic-config\archive\vendor-skills-removed-2026-09-17\` — nine
  integration and migration skills for paths this app does not use were removed on 2026-09-17.
  Restore to `shared/.ai-context/skills/` and `sync`, never to a checkout alone.

## Slash commands
`/explore` `/validate-project` `/lint` `/test` `/refresh-catalog` `/create-entity`
`/create-crud` `/diff-local` `/snippet`

## Project map
- **Main** — the app (~764 microflows; naming `ACT_/SUB_/DS_/NAV_/WFS_/SCE_`; ~23 entities).
  **Core** — accounts, passwords, config constants + scheduled events. **Titan_Theme** — styling.
  Everything else (Administration, Atlas_*, Email_Connector, DocumentGeneration, …) is
  standard Mendix marketplace/system.
- Roles: Consultant / Project Manager / HR / Titan Manager (admin) + external **Customer**
  (approves via emailed token link, no login). Auth = **Mendix forms login** (`Core.Login` →
  `Core.NACT_Login` → `NanoflowCommons.SignIn`); accounts are local, provisioned via
  `Core.ACT_Account_New`. OIDC/Entra SSO was removed 2026-08-05 — do not reintroduce it without
  asking. Note `Email_Connector` still uses Microsoft OAuth for *outbound mail*; that is
  unrelated to sign-in and must stay.
- Tickets: **TT-###** (Jira — project `TT` on `rapidappwerks.atlassian.net`, cloudId
  `d57690da-0203-4420-9d34-7c45277bd305`; read via the Atlassian MCP, OAuth through
  `mcp__atlassian__authenticate`). Cloud: `titantime100-development.mendixcloud.com`.

## Host workflow

Claude Code runs **on the Windows host** (no devcontainer) alongside an open Studio Pro 11.12.2.
Four PreToolUse/PostToolUse hooks match **both** the Bash and PowerShell tools. Each refuses and
prints why, so you do not have to remember the shapes — but the rules they enforce are:

- **`guard-git.py`** — decides from the **resolved target**, not the shape of the flags. A repo
  whose git root holds a `*.mpr` is a **model repo**: read-only git, so `commit`/`push` stay blocked
  there on every branch. Every other repo (`..\tests`, `..\ui`, `titan-agentic-config`) may commit
  and push freely. **No** repo may run the work-destroying forms — `reset --hard`,
  `checkout -- .`, `restore .`, `clean -fd`, `stash drop/clear`. It fails **closed**: git it cannot
  parse, or git reached through `bash -c`/`xargs`, is refused. It replaced a regex on 2026-09-08
  that had three verified holes, one of which was a blanket `-C` exemption — **do not reintroduce
  one**; that flag is now the normal way to name a repo, not a signal.
- **`guard-exec.sh`** — blocks every mxcli disk-write form and `mxcli docker`, and fails closed if
  `guard-git.py` or python is missing rather than leaving git unguarded.
- **`pre-write-checkpoint.sh`** — on every mutating MCP tool, a real MPRv2 checkpoint via
  `git stash create` (captures `.mpr` **and** `mprcontents/`). It snapshots the *last saved*
  state; unsaved Studio Pro edits are undone with Ctrl+Z in Studio Pro.
- **`post-write-remind.sh`** — after a mutating MCP tool, restates: unsaved, validate with
  `ped_check_errors`, disk reads are stale.

The MCP server is registered in `.mcp.json` (project scope) and enabled in
`.claude/settings.local.json`. **`.mcp.json` is per-instance, not shared** — each checkout carries
its own port, generated from `..\instances.json`, and since 2026-09-15 there is one instance:
`main` on **7782**. Enable it in Studio Pro under **Preferences → AI → MCP Server**, on that port.
If it will not connect: the port preference is **one global value per Studio Pro version**, shared
with the Demo App on this machine (7785–7786), so whichever app launched last owns it — and a
server can bind the port and be **disposed seconds later** while Preferences still displays it.
Neither the dialog nor `Settings.sqlite` is evidence; only an HTTP call or Studio Pro's log
(`%LOCALAPPDATA%\Mendix\log\11.12.2\log.txt`) is. Fix by toggling the server off and on.
Durable backup of this config: `C:\Users\Josh\titan-agentic-config` (run `restore.ps1` after a
re-download, then re-activate settings).
