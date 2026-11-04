# Titan Time: project rules

The mendix-agentic suite provides the gates and the general rules; this file holds Titan Time's
own rules, and they win wherever they differ from the suite.

## The app

- Mendix **11.12.2** timesheet → multi-stage approval → export app. Model file `Titan Timee.mpr`.
- **Main** is the app (naming `ACT_/SUB_/DS_/NAV_/WFS_/SCE_`); **Core** holds accounts, passwords,
  config constants and scheduled events; **Titan_Theme** is the styling. Everything else is
  Marketplace or system. `Main` has three hand-written Java actions (`Create_Token`, `SendEmail`,
  `ZipFileDocuments`); the rest of `javasource/` is Marketplace or generated proxy code.
- Roles: Consultant, Project Manager, HR, Titan Manager (admin), and the external **Customer**, who
  approves through an emailed token link with no sign-in. Sign-in is Mendix forms login with local
  accounts (`Core.ACT_Account_New`). OIDC/Entra SSO was removed on 2026-08-05: don't bring it back
  without asking. `Email_Connector`'s Microsoft OAuth is for outbound mail, unrelated to sign-in, and
  stays.
- Tickets are **TT-###**. Cloud dev is `titantime100-development.mendixcloud.com`.

## This checkout

- **The checkout carries `.claude\` and this `CLAUDE.md` on purpose** (tracked; see `.gitignore`).
  They are not strays, whatever the workspace check or a reviewer's hygiene list says. A change to
  either ships with Josh's next Studio Pro commit, so name it in the hand-off.
- Work happens on `main`. There is one checkout, `main` (MCP port 7782); `main2` and `main3` were
  retired on 2026-09-15: never recreate them or point a tool at them. If work genuinely needs a
  scratch checkout, ask Josh; `..\tt-instance.ps1 new` makes one properly.
- The MCP port preference is shared with the Demo App (7785–7786). Only an HTTP call or Studio Pro's
  log (`%LOCALAPPDATA%\Mendix\log\11.12.2\log.txt`) proves the server is up, never the Preferences
  dialog; toggling the server off and on fixes a disposed one.
- **Titan's own tools that stay for now** (until the suite's versions ship, SPB-142): the
  `screen-demo` and `pre-commit-check` skills, and the `guard-exec.sh` and `post-write-remind.sh`
  hooks. Titan's own for good: `e2e-autofix`, `ui-research`, `.claude\tools`, `.claude\lint-rules`.
  Where a gate below names `screen-demo` or `pre-commit-check`, it means Titan's copy, not
  `mendix-agentic:`'s.
- **mxcli never writes.** `guard-exec.sh` blocks every mxcli disk-write form and `mxcli docker`
  (11.12 refuses to load a model they write). mxcli reads are a last resort: they show the last
  save and misread 11.12.2. They are still the only way to read snippets and layouts, the call
  graph and full-text search; say the result is from the last save.

## Saving and running (Studio Pro 11.12.2)

Overrides the suite wherever it has Claude save, start or restart the app in a session Josh drives.

- **Claude never saves and never runs.** Ctrl+S and F5 are Josh's. A write stays in Studio Pro's
  memory until his Ctrl+S, so the normal end state of a build is *live in Studio Pro, unsaved*: say
  so at hand-off.
- Anything that reads disk (mxcli, `git diff`, the mirror's save clock, `oql --direct`) needs his
  Ctrl+S; anything that needs a build (generated flows, unit tests, the mirror's build clock) needs
  his F5 as well. Ask for them under `# Next Steps`.

## The gates

Titan's gate names, mapped in `.claude\mendix-project.json`: **Gate 1** understand, **Gate 2** the
mirror, **Gate 3** build, **Gate 4** review, **Gate 5** verify, **Gate 6** dev evidence. There is
no plan stop: Gate 1's approval is the go-ahead, and the change built in the mirror is the proposal.

**Standing opt-out:** a test-only e2e fix, and the `e2e-autofix` loop, run without gates (see
*End-to-end tests*).

### Gate 1

`mendix-agentic:gate-1-understand`. "How it works today" is the model read live. The person in the
plain language is a consultant, project manager, HR, the Titan Manager or a customer. For a bug,
the technical cause goes in Gate 2's decision log. The Gate 1 wording opens Gate 6's evidence doc.

### Gate 2: build it in the mirror

`mendix-agentic:gate-3-mirror`, with these differences:

- **Make the call and write it down.** Where a plan would have asked a question, build the design
  you'd recommend and put the other in the decision log. Stop and ask only when building the wrong
  one would be expensive to undo.
- **The decision log** goes with every Gate 2 (it replaced the plan). One entry per genuinely open
  call: **Decision**, **Why** (including what in the model forced it), **Alternatives** (and their
  cost), **Reversibility**. For a bug it leads with one hypothesis, the specific evidence for it
  (quoted), what would disprove it, and an honest confidence.
- **What the mirror can't show:** the domain model, security and entity access, navigation documents
  and scheduled events get a short written proposal at this gate instead. Say so in one line.
- **Run `npm run blast` before any theme edit** and report which pages the rule reaches.
- **Hand Josh** what the suite lists, plus: `npm run diff -- --reference` against the committed
  baselines; the decision log; the divergences that bear on the change (cite from
  `ui\DIVERGENCES.md`'s index, *Which of these can move a screenshot*); and a **`screen-demo`
  recording of the mirror**, one per role it touches, once the design has settled (never between
  iterations). Skip the recording, in one line, for a behaviour change that never reaches a screen,
  a domain/security/navigation/scheduled-event proposal, or a styling fast-lane change.
- Once the design has settled, and before the hand-off: `npm run check -- <the pages you touched>`
  green, `npm run lint`, the baselines it moved (`npm run diff -- <pages> --update-reference`,
  committed with it), the `DIVERGENCES.md` entries, the `ui` commit.

### Gate 3: build

`mendix-agentic:gate-4-build`. **Skipped when the change set holds no model document** (styling
only: the SCSS is already in the checkout and rides into Josh's next commit; name the files again).
Once Josh has saved and pressed F5, `npm run flows:generate` regenerates a ported flow; a difference
from the approved override is a porting error, not a mirror one.

### Gate 4: review

`mendix-agentic:gate-5-review`, with `mendix-agentic:model-reviewer`. **Skipped when the change set
holds no model document** (styling-only changes are covered by `blast` and `diff --reference`
instead). Every reviewer brief also carries, as project rules, the *Model rules* and *This
checkout* sections of this file. **No recording of the local app closes this gate**: Titan's
recordings are of the mirror (Gate 2) and cloud dev (Gate 6).

Risk surface here includes anything touching the **export/invoicing money paths** and any
**email type**.

### Gate 5: verify

`mendix-agentic:gate-6-verify`, with these differences:

- Lint (`mxcli lint`, last save) and the unit tests (Core → `995. Unit Tests`) run as Titan's
  `pre-commit-check` describes, after Josh's Ctrl+S and F5; read the unit-test result from the
  database. If he hasn't saved, ask; otherwise report NOT RUN. With no model document in the change
  set, the model half is skipped and the mirror's checks are the gate.
- Run `pre-commit-check`'s find steps; write the missing unit tests without asking; doc gaps are
  Josh's pick.
- The changed screens are not looked at in the local app or from a local recording: they are
  approved in the mirror at Gate 2 and proven on dev at Gate 6.
- **The e2e suite is swept, never run here, and never grows** (see *End-to-end tests*).

### Gate 6: dev evidence

Replaces the suite's summary gate. **No Jira comment:** never post a ticket summary to Jira or offer
to. Gate 6 needs no approval and posts nothing.

1. **Wait for the dev deploy** after Josh commits and pushes. Prove it from the Deploy API:
   Development **Running** a `ModelVersion` carrying the commit's short hash (`2.0.119.695d882a` is
   commit `695d882a`) or a later one. Poll in the background. If the session may end first, leave a
   project memory naming the ticket, the commit and that its dev evidence is pending.
2. **Gather the evidence** with `screen-demo` → *Dev evidence*: a dev recording when a person would
   see the change, otherwise the log line, data, email or screen state that shows it.
3. **Write `Desktop\artifacts\recordings\titan-time\<ticket>\EVIDENCE.md`** in the shape
   `screen-demo` gives and open it for Josh. It opens with the Gate 1 wording, names the build and
   commit, and says what dev could not show.
4. **If the ticket changed the e2e repo**, that PR's description opens with the Gate 1 wording, and
   the PR is created only after Josh approves the description.

## Model rules

- **Week vs invoice month.** Weeks are stored Sun–Sat but the business invoices by Friday, so month
  bucketing uses **`EndDate − 1`**. They diverge whenever a week-ending Saturday is the 1st.
- **The Anonymous `AssignmentAttachment_AssignmentEntry` grant is intended.** Tooling has silently
  deleted it before: after any change to `Main`'s security, confirm it still exists. It is not a
  finding under "anonymous access on a stored entity".
- **Unit tests** go in Core → `995. Unit Tests/<Subject>`, named `UT_<prefix>_<Target>_<Behaviour>`,
  with **zero parameters or exactly one named `UnitTestContext`**, returning Void.
- **Snippets.** `Main` has none (TT-724 folded them into their pages); the one first-party snippet
  left is `Titan_Theme.Snip_MyProfile`, kept on purpose. Marketplace snippets are never folded. A
  snippet that needs frequent edits is folded into its callers and the duplication registered in
  `tools\mirrored-regions.json` (`tools\MIRRORED-REGIONS.md`).
- **Name every widget you create.** When a change renames, removes or adds a widget, grep the e2e
  suite for its `.mx-name-*` selector (`grep -rn "mx-name-<Name>" suites/ lib/` in the e2e repo).
- The project's lint conventions and accepted findings are in `.claude\lint-rules` and the lint
  register.

## Docs

`docs/reference/` holds the facts the model can't; `docs/README.md` is its map and rules:

- **A document leaves when its work lands.** Delete a finished plan; don't mark it done.
- Per-element prose goes in the element's `Documentation` property.
- No dates in the filenames of documents that stay, no regenerable dumps, one document per open
  thing.
- **Data migrations and startup steps are recorded by ticket** in `docs/reference/`
  (`DATA-MIGRATIONS.md`). The email catalog is `docs/reference/EMAIL-CATALOG.md`.

## End-to-end tests

A separate repo, `JoshNorris-Titan/titan-time-e2e`, at `C:\Users\Josh\Mendix\Titan Time\tests`.
**Its own `CLAUDE.md` is its manual.** This workspace's settings name it (`workflow.tests`).

- Address it by absolute path: `git -C "C:/Users/Josh/Mendix/Titan Time/tests" …`. A bare `git` from
  the workspace is the model repo.
- **Commit, push and open PRs there.** Cut a small branch from a freshly fetched `origin/main`,
  then `gh pr create --repo JoshNorris-Titan/titan-time-e2e`. A fix there goes as its own PR, never
  in the model commit.
- **Never run it against Josh's local app.** Its accounts are different and it deletes and
  re-provisions data. Always an explicit deployed `--base-url` (cloud dev), through
  `.claude\tools\e2e-local.sh`, which refuses a local target; `run-tests.sh` itself has no guard.
- **Never add a spec unless Josh names one.** The suite is the core journey only (sign-in, entering
  and submitting time, PM and customer approval, HR processing and export, the customer-link and
  isolation checks). A ticket's e2e work is: sweep the specs, and fix a kept spec the change made
  broken or stale, on a fresh branch. A behaviour no spec covers is a unit test if it can be one,
  otherwise a line in the report. A fixed spec can't go green until the change is deployed: say so.
- **A failure's path is a gate decision.** Prove the cause against the running app first. A fix
  wholly inside the e2e repo runs with no gates; a failure pointing at the model enters Gate 1; if
  you can't tell, it's Gate 1.
- **When Development is down**, check the e2e suite's recent runs
  (`gh run list --repo JoshNorris-Titan/titan-time-e2e --limit 6`): its morning window is
  ~05:55–07:30 UTC.
- The e2e role-account credentials are in the archived `FINDINGS.md` at
  `C:\Users\Josh\titan-agentic-config\archive\plans-2026-07-30\`.

## Release notes

Videos for a release page are recorded **on cloud dev only**: never the mirror, never Production or
Acceptance. A recording counts only if it was made on dev after the ticket's deploy. Use the
`manual_*` accounts (`e2e_target_admin` for Administrator-only screens) and pass the password in an
environment variable.

## The UI mirror (`..\ui`)

Its own repo, `JoshNorris-Titan/titan-time-ui`. The engine's rules are in `ui\CLAUDE.md`; these are
Titan's on top of them.

- **Gate numbers.** `ui\CLAUDE.md` uses the suite's numbers (mirror = Gate 3, build = Gate 4) and
  points at `..\CLAUDE.md`; here the mirror is **Gate 2**, the build **Gate 3**, and the rules are
  this file.
- **Git: commit and push freely, straight to `main`**, when a piece of work meets its acceptance; no
  branch or PR per segment. This overrides the engine's "ask first".
- **Ports:** Titan's dev server is 5173. If 5173 is taken (often by WebCoQuote), start it with
  `npm run dev -- --port 5174 --strictPort` and pass `MIRROR_URL=http://127.0.0.1:5174`. Never two
  Titan dev servers.
- **The save clock is Josh's Ctrl+S** (11.12.2 doesn't save writes by itself), the build clock his F5.
- **Layout and tables.** Use the theme's flex and grid classes (`tt-row`, `tt-stack`, `tt-gap-*`) or
  a new class in the checkout's SCSS. Tables follow `Main.Report_OnProject` (`.tt-roster-row`) and
  `docs/reference/css-grid-tables.md`. An existing Data grid 2 a ticket touches is rebuilt that way
  by default; keeping it needs a reason at hand-off.
- **Heavy verification:** once per session, in the background, the moment Josh approves Gate 2:
  `npm run gate`, then `npm run nightly`. Only one background run at a time (each starts its own
  Chromium and dev server). **Never run `oracle` beside a port**: Studio Pro serves one request at a
  time and the queued read looks like the timeout a port write must never be re-sent on. Skip the
  steps that can't apply (`node scripts/verify.mjs --list`).
- The mirror's own browser tooling points only at the mirror's dev server, never the local app or a
  deployed environment (Titan's `screen-demo` handles dev recordings).

### Styling fast lane (Titan's, stricter than the engine's)

Entry and tripwire as in `ui\CLAUDE.md`. In the lane:

1. `npm run blast -- <scss file>` before the edit; report its reach.
2. `npm run css:verify` is the freshness check, not `sync` (CHANGED, exit 2, is expected).
3. `npm run shot -- <the pages blast named>`, then
   `npm run diff -- --reference --reached-by <scss file>`, and read `VERDICT-THEME moved=N`.
4. One human look: Josh, starting with the pages that moved. A page that moved which blast never
   named stops the lane.
5. Name the edited SCSS files, once.
6. After Josh's F5, `npm run diff -- --update-reference` and commit `ui\baselines\` in the same `ui`
   commit.

The lane drops Gate 1's stop, Gates 3 and 4, and Gate 5's model half. **Gate 6's dev evidence
still applies.**

## How to report

- Never dump raw tool payloads (PED JSON, MDL) in chat; describe changes as a numbered
  plain-language list. Show the raw form only when asked.
