# Mendix starter: decisions

**The mirror is retired; six gates (Josh, 2026-11-13).** Everything below that describes
the UI mirror, a Gate 3 built in it, its port, reference pictures, nightly check or styling fast
lane, `screenDemo.target: "mirror"`, or the gates numbered 1 to 7, is history. Now: six gates,
numbered the same in every project (1 understand: one local page with the summary, a true-to-life
design of the part that changes and the open questions; 2 plan; 3 build; 4 review; 5 prove; 6
summary). "Auto-approve" with Gate 1's approval lets the plan and the review level through unless the
plan finds something Gate 1 never mentioned (who can see or change what, data deleted, a design that
can't be built as approved). Gate 5 puts the running app beside the approved design and lists every
screen a styling change can reach (`style-reach.mjs`), with before and after pictures where running
the app is allowed. Screen demos record the local app after the work, or a deployed environment.
Projects no longer rename or renumber gates; only the plan stop can be left out.

**Build status (2026-10-22): unparked.** Step 1 (workspace and guardrails) is built as plugin
version 0.1.0 in `plugin/` (see `plugins/mendix-agentic/CHANGELOG.md`; tests: `node --test
plugins/mendix-agentic/test/hooks.test.mjs`). Not yet tried on a real Mendix app or installed in any workspace;
First real use: the **Ameristar Orion X** POC workspace (`C:\Users\Josh\Mendix\Ameristar Orion
X`, app in `main`, Studio Pro 11.15.0, connection on 7790, repo
JoshNorris-Titan/ameristar-orion-x), set up 2026-10-22 with scaffold-workspace; all four setup
checks passed. It is the test app for the authoring step.

Step 2 (authoring) is built as plugin 0.2.0: the `studio-pro-authoring` skill with 16
chapters, the 11.15 handler guard, and the two helper skills. The connection re-test ran on
the POC (Josh approved tests 1–5, declined the Undo test); results are in
`plugins/mendix-agentic/skills/studio-pro-authoring/reference/tested-limits.md`.

Step 3 (gates) is built as plugin 0.3.0: gate skills 2, 4, 5, 6, 7 and handoff, the
model-reviewer, plan-critic and adjudicator agents, and the manual's gates section (since suite 1.7.0 the suite's core). Not yet run on
a real ticket. Still to build from L8: `/design-options` and the saved workflows for it and for
level 4–5 review. Next steps after that: model setup (L3–L6, including the Unit Testing module and
its remote API so Gate 6 can run tests), then the mirror, then the entry skill.

**Build-out (plugin 0.4.0, 2026-10-22, stopped at the usage limit):** built and integrated:
design-options + workflows, scaffold-model-structure, scaffold-security, naming rules + hook,
scaffold-core-module, scaffold-verification, pre-commit-check, check-logs, scaffold-theme,
scaffold-environments, release-runbook, add-email, add-token-links, add-sso, new-mendix-project.
**Gate 3 has its own skill** (`gate-3-mirror`, Josh, 2026-10-22). **How email is sent is not
decided** (Josh, 2026-10-22): built-in Send Email activity vs Email Connector templates is chosen
per app when email is first needed; `add-email` presents both.

**Mirror finished (plugin 0.5.0):** `scaffold-mirror` with its template in
`plugins/mendix-starter/skills/scaffold-mirror/template/` (since mendix-agentic 1.6.0 the suite's `mirror/template`, a managed copy, inventory in its `EXTRACTION.md`); read path proven on
11.15 against the POC. Still open: the port's write step (untested), the starter's layout
components (written on the first app), generating the navigation menu, and the undecided items
in the mirror report (axe scan, mirror backup, a `gate-3-mirror` skill, the Gate 3 turn cap).
No write path of any setup skill has run on a real app yet.
**Open for Josh:** stray commit b8dc393 ("reg", author t <a@b>) made by a build agent; the
auto-backup now refuses to push commits not authored by Josh, so nothing pushes until Josh
resets or keeps it (`git reset --mixed b4c0135` keeps all files). Also delete the stray `app/`
test repo in the starter folder.

**Studio Pro 11.15 changed the rules (found 2026-10-22):**
- **Writes save themselves.** Every connection write is on disk at once; "Josh is the save" and
  "disk is stale" no longer hold. The manual's golden rules now say: changes save themselves,
  Claude never commits, Josh reviews and commits from Studio Pro.
- **Access can be reduced** over the connection (roles and access rules), unlike 11.12.2.
- **The connection can commit/push the app** (`vc_commit`, `vc_push`): blocked by the plugin.
- **The connection can run and stop the app** (`mendix_app`): **Josh allowed it** (2026-10-22),
  controlled per workspace by `allowRunApp` in `.claude/mendix-project.json`, true by default.
- Snippets and layouts are refused on create; nanoflows are not addressable.
- Studio Pro serves 21 Mendix skill files over the connection; starter chapters point at those
  for mechanics.

**Unit tests stay in Core (Josh, 2026-10-22).** Tests in Core → 995 Unit Tests call Main's
flows, so Core depends on Main for its tests; that is accepted. The unreviewed "Core never
depends on Main" suggestion applies to everything except the unit tests.

**Titan Time is out of scope for this project (2026-10-22).** Leave it exactly as it is: no
switching it to the shared checks, no fixes, no tickets. Another agent handles Titan Time.

**Studio Pro version rule (2026-10-22):** new apps use the newest released Studio Pro unless
Josh names a version, and the version is checked, never assumed (the setup skill reads Mendix's
release notes and compares with what is installed). As of 2026-10-22 that is **11.15.0**
(released 2026-09-30); this machine has up to 11.12.2 installed, so 11.15 needs installing before
the authoring step tests the Studio Pro connection.

Status (2026-10-22): layer review finished, every item decided. **Parked before building.** Josh may
add more items first; don't start building skills until he says so.

The full item text was in `starter-layers-review.html`, removed 2026-11-16 (in git history). This file holds the
decisions made while reviewing, so a new session can pick up without rereading the conversation.

**Versions come from GitHub, one way for every project (2026-11-03).**
Claude Code keeps one record per marketplace name for the whole machine, so per-project tag pins
would overwrite each other, and one laptop-folder declaration would move every project onto the
folder. Every real project declares `JoshNorris-Titan/mendix-agentic` on the `release` branch (moved
only at a release), stays on the version it installed, and records it in `mendix-project.json`
(`"suite"`). The session start says when it's behind; `upgrade-suite` moves it. Test copies load the
repository with `--plugin-dir` instead. A second dev marketplace in the repo was tried and refused:
plugin sources must start with `./` and may not climb or follow links.

## Picks

Every item in L0–L9 is **Keep** except two **Drop**s:

- L5: AI assistant connection for end users
- L9: Style-guide research decision pages

End-to-end tests are left out of the starter on purpose.

## Decisions made in review

- **Mendix's own `mx` may write the model** (Josh, 2026-12-22; SPB-191), for conversions, widget updates and
  anything else it does well. The Studio Pro connection stays the normal route. Two basics are kept: the app is
  closed in Studio Pro, and the guard takes a restore point first. mxcli writes stay refused, since they give a model
  Studio Pro 11.12 won't open.
- **An app moves to a newer Studio Pro by `mx convert`, on a branch of its own** (SPB-192, 2026-12-22, from the decision above):
  not by opening it in the new version. A trial on a throwaway copy comes first, Josh says yes to the conversion, and pushing,
  merging and the cloud environments stay his. The skill is `upgrade-studio-pro`.
- **No mxcli anywhere.** The mxcli write guard is gone, and so is the Starlark lint. The L3/L4
  naming and security rules are checked by the Gate 5 reviewer from a written checklist.
- **L0 workspace:** one Mendix checkout, always on main, inside an outer workspace folder that holds
  everything else (mirror, manual, skills, hooks, tools). Claude never commits to the Mendix repo.
  The workspace folder is itself a private git repo with an auto-push Stop hook, which replaces the
  separate backup repo and backup/restore scripts. The mirror is its own repo, nested in the
  workspace and gitignored there.
- **L2 snippets:** none. One page serves several scenarios through conditional visibility. Where a
  section really is copied, every copy has the same `shared_`-prefixed container name, and Claude
  searches for the other copies before editing one. No register, no checker.
- **L3:** pages use only their own module's data, except Core's account and configuration entities.
  A business key goes only on entities that leave the app, and may use a unique validation rule (the
  one exception to "no entity validation rules"). The `SNIPPET_` prefix was removed.
- **L4:** token links are an add-on. Every project starts on local accounts (admin-created with an
  initial password, forced change on first login, forced reset after N days), built so SSO can be
  added later: email is the identifier, data links to the account, and password handling stays in
  Core 903.
- **L5:** email templates are an add-on, and the starter does not depend on email. The status-change
  log is built from day one: a general ChangeLog in Core.
- **L6:** widget-to-browser reference ships trimmed to the general rules, stamped with the Mendix
  version, and rechecked against the installed version by the setup skill.
- **L8 gates:** 1 Understand → 2 Plan (stop; when nothing is open, plan and build share one
  approval) → 3 Build in the mirror (stop; skipped when the change has nothing to show) → 4 Build in the model → 5
  Review → 6 Tests → 7 Ticket summary. "One ticket per session" is softened to "usually".
- **`/design-options` skill (new):** during the plan, it takes the UI element being discussed, has
  3–5 agents each design a different take on it, and builds one local comparison page to choose
  from. The page is very loosely based on
  `C:\Users\Josh\Desktop\artifacts\line-items-discoverability-options.html` (TT-788).
- **L9 mirror:** the fast lane keeps only the "which screens it reaches" check; the screenshot diff
  is dropped. The add-on is **built now**, alongside the day-one skills, and tested against Titan
  Time. *Superseded in part (2026-11-03, shipped in suite 1.12.0): Josh
  chose Titan Time's full lane, so the screenshot comparison is back: committed reference pictures
  per mirror page, compared on the screens a style change reaches, with one look from Josh.*
- **Setup writes through the model service on its own approval (2026-12-11, SPB-097).** The workspace step
  switches the model service's settings on (the suite's `setup.mjs`), reopens the Studio Pro Josh created the app in
  once through the suite so the service runs (`revive.mjs --model-service`, before Sitting A), and records setup's
  write approval (`setup-approval.mjs begin` then `start`; `end` after the final pass; `begin` since SPB-132). Starting `/new-mendix-project` is the
  approval. It is narrow: a session Josh drives only (never a hands-off run), the workspace's own app, while
  `work/setup.md` exists and before any ticket work, 24 hours at a time. So `jobs.mjs` makes the scheduled events in
  setup, and Sitting B6 only gets them when the service can't be started. Rejected: a `jobs.mjs`-only approval (the
  move into `997. Scheduled Events` is `restructure.mjs`), a fake Gate 1 record for setup (it would look like ticket
  work and outlive setup), and asking Josh to open Studio Pro through the suite at the kickoff (one more step for him).
  What the new `autonomous` block changes in a starter workspace (review round 2): on 11.12.x `app-run.mjs` names
  `run-app.ps1` to run the app instead of "ask Josh to run the app (F5)"; the approval hook's always-on protections
  (no tool call writes a plan approval line or edits a plan's Approvals section) apply to Josh's own sessions there;
  the workspace doctor checks `autonomous.modelPort` and `reviewPort` against `mcpPort` and Mendix's reserved ports;
  and `setup.mjs` moves a default app id or port on when a workspace beside it (by its settings, or by its text when
  they don't read) or another app's model-service token on the machine already uses it, refuses a given one that
  collides (even one equal to this workspace's own id, when a neighbour has it too), keeps this workspace's own
  id and ports across `--off` (in `.claude/state/autonomous-app`, which counts only for the workspace whose path it
  records, so a copy made elsewhere takes nothing from it), and only notes a kept value that a neighbour shares. No hands-off run starts: that still needs the kickoff (`kickoff.ps1`) on a proven Studio Pro version.
- **Setup's approval starts only where the starter began a setup (SPB-132, 2026-12-18).** A ledger alone was
  enough for `setup-approval.mjs start`, so a workspace that kept `work/setup.md` after setup (or a clone of one, or
  one the starter didn't make) could open every model-service write for 24 hours. Now scaffold-workspace runs
  `setup-approval.mjs begin` once, in step 5.4, minutes after step 5.1's `git init` (it needs no `.mpr`, so it
  doesn't wait for the checkout); it writes `.claude/state/setup-approval.begun`, keyed by the workspace folder, and
  `end` removes it. `start` needs that mark (this folder's, not dated ahead, at most 30 days since `begin` or the
  last `start`), or, for a setup an older starter began before `begin` existed, the approval record its last
  `start` wrote (this app's, not ended, run out at most 3 days ago). Resumes, check 3 and the final pass run `start`
  alone. `.claude/state` is gitignored, so a clone never carries the mark; a file copy does, but it counts only in
  the folder it names. Since a session refused by `start` could run `begin` itself, `begin` marks only a workspace
  that is evidently new: its own git repo, not shallow, not inside another repo, with no commit anywhere in its
  object store (reachable or not, so an orphan branch, a deleted branch or an amended commit don't hide old history)
  whose author or committer date is more than 24 hours old, read with the caller's `GIT_*` settings removed. What it
  can't tell apart: a workspace made in the last day outside the starter with a `work/setup.md` that then runs
  `begin`, and a setup finished within a day of its creation whose state folder was then deleted. A setup really
  still under way that can't show it (moved to another machine or a copy, stopped before 5.4's `begin` and picked
  up more than a day later, or paused past 30 days) is Josh's call: `begin --josh`, which skips only the
  "evidently new" check and refuses inside a Claude Code session, so he runs it in his own terminal. Like the
  other setup records, these stop slips, not a determined session: writing the mark by hand does the same.
  Rejected: running `begin` in check 3 next to the first `start` (round 1; check 3 can run days after `git init`
  while the run waits for the checkout, which would push a real setup onto Josh's path); a mark keyed by the app id
  (there is none before 5.4's `setup.mjs`, and a folder key also stops a file copy); reading "finished" out of the
  ledger (free text, no fixed "done" line, and an older ledger has none); "the ledger is already committed" (the
  auto-backup can commit it early); commits in the app's own checkout (a downloaded app comes with history); and a
  mark with no fallback (it would strand setups already under way on an older starter). The fallback's 3 days: a
  starter 2.3.x setup renews at every resume, so a longer pause goes to Josh too.
- **Review ports are kept apart per machine, and the doctor checks them too (SPB-140, SPB-148, 2026-12-17).** Both
  halves, because each misses a case: allocation only helps a workspace being set up, the doctor only one that already
  clashes. `setup.mjs` and the review page server (`serve.mjs`) list the workspace in
  `%LOCALAPPDATA%\mendix-agentic\workspaces`, one file holding only its path; `setup.mjs` moves a default on from any
  id or port a listed workspace uses, wherever it is, as it already did for the ones beside it. The workspace doctor
  warns when a known workspace's review port is one of this one's ports, or uses this one's review port; it never
  changes a setting, and stays read-only (it doesn't list the workspace). Rejected: keeping the port numbers themselves
  in the machine folder (a second copy that goes stale when a project edits its settings), and moving an existing
  project's port automatically (its setting, and its forwards and links may name it). A leftover proof copy with the
  original's ports is warned about too: both can't run at once. Known limit: a workspace elsewhere that has run neither
  `setup.mjs` nor a hands-off run since this release isn't seen until it does.

## Mendix practices we never follow

Normal Mendix practice that these projects never do. The list is growing; it lives on the layers
page under "Mendix practices we never follow".

- **Atlas UI styling.** No Atlas classes, design properties, building blocks, page templates or
  Atlas layouts. Revised 2026-10-22 after the nine-angle review: full removal is not possible
  (Mendix marks Atlas Core required; the theme does not compile without Bootstrap and the client
  base styles; Marketplace widget stylesheets use Atlas variable names). So Atlas Core stays
  installed with every optional exclusion switch on and the modern-client flag set, the theme
  defines the few Atlas variable names from its own tokens, and the project ships its own layouts
  and sign-in, entry and error pages. (Titan Time builds on Atlas and overrides its variables;
  the starter does not.)

## Workflow upgrades (adopted 2026-10-22)

Three research agents compared the workflow with late-2026 top practice; the findings and sources
were in `workflow-upgrades-review.html` (removed 2026-11-16, in git history). Josh adopted all 19 suggestions. They are folded into the
layers page (marked "Workflow upgrades review" in each item's source column):

- **Rulebook:** every manual under 200 lines, rules only (since suite 1.7.0 a project's `CLAUDE.md` holds only its own rules; see below); each gate's procedure is its own skill; no
  dated history. The root router does not import the mirror's manual (mirror rules are path-scoped).
  One authoring skill acts as a router over ~15 reference chapters, replacing the 46 flat files; no
  skill file over 500 lines.
- **Plan (Gate 2):** written to a file per ticket in the workspace repo, ending with a definition of
  done split into checks Claude can run and checks that need Josh's save or run. The plan names the
  review level. Risky tiers (security, scheduled, money, cross-module) get a fresh-agent critique of
  the plan before Josh reads it. A `/handoff` skill writes a note for work parked mid-ticket.
- **Enforcement (L1):** a Stop hook blocks finishing while a model write has no later error check; a
  write-time hook applies the naming and placement rules to the MCP payload and refuses breaks;
  nesting off by setting; a write ledger replaces the repeated reminder and is re-printed after
  compaction; the git guard runs only on git calls.
- **Review (Gate 5):** the reviewer gets the contract (Gate 1 wording, plan requirements and document
  list), never the reasoning, and reports only correctness or requirement gaps. A finding is
  dismissed only with the refuting live read or by escalation; disputes at levels 4–5 go to a fresh
  adjudicator. Non-negotiables live in agent definitions; the reviewer preloads its skill and keeps
  project memory.
- **Closing (Gates 6–7):** every "passed" carries the call and its output; a new unit test is listed
  only after a re-read confirms it calls the flow and could fail. Gate 7 reconciles its change list
  with the reviewer's list and with git after the save, and ends with one process lesson and where
  it now lives. Memory that becomes policy moves into the rulebook; every session starts in the
  workspace root.
- **Mirror (day one since the nine-angle review):** after Josh's F5, Claude compares the real screen with the approved Gate 3
  screenshot. Loops with a turn cap are allowed in the mirror and for low-level review fixes, never
  over model writes. `/design-options` and level 4–5 review are saved workflows.

## Nine-angle review (2026-10-22)

Nine agents reviewed the whole starter; the merged findings (70 suggestions) are in
`starter-full-review.html` (removed 2026-11-16, in git history). Josh reviewed a shortlist of 19. The other 51 have not been
individually reviewed and are not decided.

**Adopted:**
- Atlas: keep Atlas Core installed, styling switched off with the exclusion switches (see the
  never-list above).
- Re-test the Studio Pro connection's limits at setup and stamp them with the Studio Pro version:
  snippets, nanoflows, layouts, removing access, whether a write saves itself (11.15 Maia
  auto-save), and the port actually bound (11.13 picks a free one).
- Passwords: no periodic forced reset; minimum length 15, no character-mix rules, Production
  security level in the cloud for the built-in lockout; forced change on first login stays.
- Token-link add-on: the anonymous role has no rules on stored entities; the landing flow checks the
  token on the server and fills non-persistent objects; tokens hashed, expiring, single-purpose.
- Secrets never live in the model: credential constants ship blank and are set and masked in the
  Portal; run configurations hold no real secrets; the test switch defaults to off and seed/reset
  flows also refuse to run on the production URL.
- Tables never send an unbounded list: a database source with XPath on the holder, or a flow with
  offset/limit plus a separate count; Previous/Next instead of "Load more".
- Bulk jobs and migrations run in batches (500–1,000, one transaction per batch via a task queue);
  large backfills are queued from after-startup, not run inside it.
- The starter ships its own layouts and sign-in, entry and error pages.
- Claude runs the unit tests itself through the module's remote API (localhost only) and a
  local-only endpoint proves which tests ran.
- The after-F5 look (Claude opens each changed screen as a test account per affected role) is part
  of Gate 6 on every project, not only with the mirror.
- New environments and release layer: one doc naming each Cloud environment, its purpose, whether it
  may hold real data and what may run against it; plus a per-environment register of every constant
  and scheduled event (intended Portal value or on/off state).
- The starter ships as a versioned private plugin (skills, agents, hooks, workflows); each workspace
  keeps only what a plugin cannot carry (manual, rules, settings, .mcp.json, project config).
- .gitattributes forces LF on .sh/.mjs/.py/.json, here and in every workspace.
- Error-check gate records each write's document before the write is sent (a timed-out write still
  lands), clears it only on a clean check of that document, and avoids the eight-block cap.
- Build order: workspace and guardrails, then authoring, then gates, used on Titan Time, WebCoQuote
  and the Demo App straight away; then model setup; then the entry skill; add-ons when asked.

**Changed by Josh:**
- **Full autonomy on the project, except git.** Every Studio Pro tool (reads and writes), file edit
  and command runs without a prompt. Git is the exception: no commits or pushes on the Mendix repo,
  the workspace repo is committed and pushed only by the auto-push hook, and any other git command
  asks. This replaces "read-only calls auto-approved; every write still asks" (L1) and the
  "permission skipping" item on the workflow-upgrades not-adopting list.

**Skipped:** moving the Gate 5 fix loop to L8 and resolving its wording.

**Mirror timing (decided after the review):** the mirror is part of day-one setup, not an add-on
and not deferred. A new app gets a mirror from the beginning, generated from **its own** model and
compiled theme (layouts, sign-in, first pages), so iteration can start at once. Only Titan Time's
generic machinery carries over (model-to-mirror translator, page renderer, flow generator, sync and
freshness checks, port tool). Titan Time's pages, sample data, behaviour overrides and divergence
list are **not** copied; each app builds its own. New skill `scaffold-mirror` runs after
`scaffold-theme`. Building the starter therefore includes extracting the generic tooling from
`Titan Time/ui` and separating it from what is Titan Time-specific.

## Screen demo in the real app (adopted 2026-10-22)

Generalised from WebCoQuote's mirror-only `screen-demo`; plan was `screen-demo-plan.md` (removed 2026-11-16, in git history). Josh's
picks: it runs when Gate 5 closes, records the **real app** (local run only), and its stills
replace Gate 6's separate sign-in look; real app only (no mirror mode); the test-account password
reaches Claude as `MX_TEST_PASSWORD`, never read from the run configuration. Amended the same day
by the unattended-setup work: setup generates the value into the gitignored
`.claude/state/test-account-password` (like the unit-test password), used when the variable is
not set.

The old skill refused the real app because scripted sign-ins used up seats. Measured on 11.15
(Ameristar Orion X, local run, one account, headless): 10 sign-in/sign-out cycles all succeeded;
without signing out the 6th sign-in failed ("Sign in failed.": 5 sessions at once, even for the
same account); a restart through `mendix_app` freed them; the first sign-in right after a start
can fail with no message (runtime not ready). So the library pairs every sign-in with
`mx.logout()`, signs out even when a step fails, switches roles in one browser, and retries once
only on the no-message failure.

**Amended 2026-11-04 (suite 1.13.0): the "real app only" pick is now the default, not the
only choice.** Titan Time and WebCoQuote can't record their local runs (different accounts; sign-in
seats), so `screenDemo.target` picks `app` (default, unchanged), `mirror` (recorded at Gate 3's
hand-off; this project's mirror proven by its provenance, signed in through the address, its bar
hidden, a server it started stopped) or `dev` (cloud dev from `screenDemo.dev`, look-only except the
listed `changeAccounts`, used by `cloud-dev-proof`). On a mirror project the local app is recorded
only after asking Josh. Josh's Gate 1 picks: dev look-only is enforced by the recorder, not just
written; a mirror or dev project skips the Gate 5 recording with one line.

## Review and proof habits from Titan Time and WebCoQuote (adopted 2026-11-03)

Approved by Josh. Ten habits the two projects grew,
now suite behaviour in 1.2.0:

- **The review level is picked after the build**, from what was actually built. Josh picks when
  he drives the session; a hands-off run picks and records why, because asking would add a third
  stop to a run meant to have two (the plan and the mirror). `review.pickLevel: "plan"` keeps the
  old way.
- **The reviewer reads the ticket itself**, says when the level is too low, works out from history
  what the ticket changed (`NOT THIS TICKET'S` for the rest), reviews changed code, theme, docs
  and deployment files line by line, flags what shouldn't ship and agent settings inside the
  checkout, and always ends with a deploy checklist naming who and where. Gate 5 now runs for a
  change with no model document too (styling, a Java action's code); it is skipped only when
  nothing in the checkout changed.
- **Existing anonymous access is checked mechanically** (`anon-access.mjs`): every place naming one
  of the guest user role's module roles at the ticket's base must still name it. A role name is
  only matched in role fields, because `System.User` is also an entity. It doesn't compare what a
  surviving access rule grants. Run over Titan Time's history (proof copy), it flagged commits
  that removed anonymous access, including three attachment flows in a "bugfixes" commit.
- **A test counts only once shown red** (`run-unit-tests.mjs --expect-red`, with the app restarted
  after breaking and after restoring). Hands-off runs do it while building, because breaking and
  restoring a flow rewrites its file and would make the recorded review stale. On SPB Starter it
  found a starter test that cannot fail.
- **Lint keeps a register** of turned-off rules and accepted findings with reasons, and a run
  counts only with a catalog line saying full mode: on Titan Time's proof copy fast mode reported
  1143 issues and hid 163 access-rule findings that full mode found.
- **Lint stops a commit only on what the change brought** (Josh's pick, 2026-11-04): a
  finding on an element the change touched, not accepted in the register, and not there before the
  change (the base is linted too). Stopping on every finding would block every commit on Titan Time
  (975 unaccepted) and WebCoQuote (453). A project's own checks run after lint, and any failure
  stops the commit, hands-off runs included (Gate 6 green runs them).
- **Proof on cloud dev** (`cloud-dev-proof`) is off unless a project turns it on; the wait is
  GET-only and tested against a local stand-in.

## Model-safety and workspace habits from Titan Time and WebCoQuote (adopted 2026-11-03)

Approved by Josh. Six habits, suite behaviour in 1.3.0:

- **Which app is proven from outside the app** (Josh's pick): the `.mpr.lock` pid must be the
  process Windows' HTTP listener names for the connection port. netstat can't say, because the
  listener holds the port as pid 4. Titan Time's marker file inside the app is allowed as an
  extra check a project names (`identity.marker`), never required, because WebCoQuote forbids
  writing anything inside its app.
- **A checkout behind the server stops the first write** (Josh's pick: stop by default, a project
  can turn it down to a warning). An unreachable server asks on each write until one Josh allowed
  has run.
- **Pages get a before-value record and an after-write report** automatically, in hooks, rather
  than a procedure Claude must remember. Only losses and moves are reported; additions are the
  edit. A root replace from the record restored a page byte-exact (11.12.6).
- **Who can see a button is checked in the verify step, after Josh saves and runs** (Josh's pick):
  it needs the compiled build, so the hook records the before-state and Gate 6 compares.
- **Data grid 2 styling** is a known trap, re-tested per version by `probe-grid-styling.mjs`.
- **The builder's brief is enforced**, not just written: the suite refuses a `model-builder`
  write outside `build-brief.json`, the ordinary shell routes around it (changing the brief,
  calling Studio Pro directly), and a brief older than 12 hours. It keeps a well-meaning builder
  in scope; it is not a sandbox.
- **A check that can't finish asks; it never waves a write through.** The preflight has a time
  budget under its hook limit, git can't stop for a sign-in, and an unreachable server is asked
  about on each write until one Josh allowed has run.

## Gate 1 and the ticket habits (adopted 2026-11-03)

Approved by Josh. Suite behaviour in 1.4.0:

- **The suite carries its own Gate 1** (Josh's pick, against the recommendation to leave
  it personal), so a project gets the whole workflow from the suite. **The suite's copy is the
  original** of the shared core; the personal `gate-1` keeps a marked copy and a suite test fails
  on drift while it is on the machine. Two copies stay because the personal one serves non-Mendix
  repos.
- **Gate 1 goes in the chat by default**; a project can choose a local page with questions
  (`gate1.output`), as the suite's own plan does (`planning/` in this repository).
- **The board is read, never written,** by `next-task` (its Jira path and list-mine mode). Board order is Jira
  rank. Gate 7 stays the only place the suite posts to a ticket.
- **Outward-wording limits are checked by a hook, not just written down**, on ticket-system writes
  and hands-off commits. They can't reach Josh's own Studio Pro commits; Gate 7 hands him a
  message that keeps to them.
- **The ticket key in commit messages is a warning, not a blocker**: Josh commits, and rewording
  pushed history is his call.

## General rules come from the suite (adopted 2026-11-03)

Built in mendix-agentic 1.7.0 and mendix-starter 1.2.0:

- **A short core at session start**, not a copy in each project's `CLAUDE.md`: the copy was 10,297
  characters in Ameristar's file, over what Claude Code passes on whole at session start, and a fix
  never reached a project that had it. The core stays under 5,000 characters (a test).
- **The starter's house style is a suite chapter**, for projects marked `conventions: "starter"`
  (Josh): Titan Time and WebCoQuote don't follow it, and Ameristar runs with the
  starter turned off, so it can't live in the starter.
- **A new app's `CLAUDE.md` is its own sections only.** Brookfield's and Ameristar's are cut back in
  their move onto the suite, once they load 1.7.0.

## The starter's Java actions (2026-12-28, SPB-316)

- **The connection's tools decide who makes the three Java actions, not the version:** with `compile_java` (11.16.0 and later)
  Claude makes, codes and compiles them; without it they stay Josh's (Sitting A4 to A6). One rule, in `java-helpers.md`: an action whose
  create is refused goes to Josh, parked and not sent again, and only that one.
- **Before security, not after:** the `.java` files exist only once the app has started, and it can start while it has no
  errors. The switch to production security can bring errors until Josh's own deletions.
- **Proven by unit tests, not by a flow made for it:** two tests call the root address and the object key; the endpoint
  answering is the third one's proof. The tests stay in the app.

## Skills to build (when unparked)

Entry skill `new-mendix-project` runs scaffold-workspace, scaffold-guardrails, studio-pro-authoring,
scaffold-model-structure, scaffold-security, scaffold-core-module, scaffold-theme, scaffold-mirror,
scaffold-verification and scaffold-gates in order. Add-ons: add-email, add-token-links (needs
add-email), add-sso.

Build order for the starter itself (nine-angle review): workspace and guardrails, then authoring,
then gates (usable on Titan Time, WebCoQuote and the Demo App straight away), then the model setup,
then extracting the generic mirror tooling from Titan Time into scaffold-mirror, then the entry
skill.
