---
name: gate-4-review
description: Gate 4 of the mendix-agentic workflow, run by the main session — launch fresh-context model-reviewer agents at the level picked when the build ended, hand them the ticket and the contract (Gate 1 wording, requirements, documents list) but never the builder's reasoning, then put a verdict on every finding, backed by evidence, and fix what is real; closes by recording the change working in the real app (screen-demo). Use when Gate 3's build is done, or when Josh says "review it" / "gate 4" / "gate 4 level N".
---

# Gate 4 — review

**Skipped only when this ticket changed nothing in the checkout**: no model document and no file
(code, theme, docs, deployment). A change with no model document (styling only, a Java action's
code) is still reviewed: the reviewer's Text files, Hygiene and Deploy blocks are the review, at
the level the tier table gives (cosmetic 1–2; Java or JavaScript action code is logic, 2–3),
and the model blocks are `n/a`. Otherwise it runs
at the level picked when the build ended (`gate-3-build`: Josh's pick; with auto-approve or in a hands-off run, the level recorded there).

## Launch the reviewers

| Level | Reviewers | Model |
|---|---|---|
| 1 | 1, quick pass: obvious breakage only (role grants, flow wiring, expression references, test selectors when `workflow.tests` is set) | sonnet |
| 2 | 1, normal review | sonnet |
| 3 | 1, thorough: edge cases, error paths, date boundaries, each role, blast radius (callers, snippet pages, enumeration consumers) | inherit |
| 4 | 2, each owning an angle named when the level was picked (Gate 3; else the plan) | inherit |
| 5 | 3, each owning an angle, exhaustively: every row touching it, whatever the tier would skip, plus blast radius | inherit |

Every reviewer is the `mendix-agentic:model-reviewer` agent. At levels 1–3 launch the one
reviewer with the Agent tool. At levels 4–5 run the saved workflow `mendix-agentic:model-review`
with `{"mode":"review","ticket":…,"ticketFile":…,"planPath":…,"base":…,"tier":…,"level":4|5,"angles":[the 2 or 3 angles from the level pick
(Gate 3; else the plan)],"projectFacts":…,"manualChanges":…,"changeList":… (where writes aren't saved by themselves)}`; it runs one reviewer per angle in parallel and returns each report
as written. If it lists a `missing` angle, rerun before judging. Each reviewer gets, as flat facts:

- the ticket's id and **the path of a file holding its text** as the ticket system has it,
  `work/tickets/<TICKET>.md` (a hands-off run already has it; otherwise copy the ticket there
  word for word first, from the ticket system or from Josh's message): the reviewer reads it
  itself and forms its own view of the intent;
- the plan file's path: the reviewer reads the **Gate 1 wording, Requirements, Out of scope and
  Documents** sections and the **Demo** line, and nothing else in it (it checks that the Demo
  line lists every screen that can start a flow ending on a page);
- the **base**: the commit the ticket started from (on a ticket branch, where it left main), so
  the reviewer can work out from history what this ticket changed;
- the tier, the level and, at 4–5, its angle;
- **the project facts**, word for word as
  `node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" review` prints them in the workspace: whether the
  starter's house style applies, the project's rule files (`workflow.rules`), its naming rules and
  where its email list is (`docs.emailCatalog`). The reviewer reads every rule file itself; a rule
  that allows something by name stops it being a finding. Don't summarise or add to the rules: the
  files are the brief. (A project that used to paste its rule sections into the brief by hand no
  longer needs to.)
- anything Josh did by hand in Studio Pro that you know about;
- on a version where writes aren't saved by themselves (older than 11.12.6, tested-limits "Does a write save itself?"; `studioProVersion`), your
  flat change list: element, module, new/modified/deleted. Nothing on disk shows unsaved work, so
  the reviewer needs it, and verifies each line against the live model rather than trusting it.

**Never** hand it the decision log, the approach, your verification evidence or any "already
checked" reassurance. It checks that every requirement is met, that nothing outside the documents
list changed, and that the project's rules hold (the starter's house style only where the project
follows it), and it reports only gaps that affect correctness
or the requirements.

**If a reviewer says the level is too low** (its LEVEL line recommends a higher one), put that
first when you show the reports. Driving with Josh: ask him whether to review again at that level.
In a hands-off run: review again once at the recommended level (at 4–5, naming the angles it
needs), and record the reason and the angles in `work/autonomous/<TICKET>-decisions.md`.
In a hands-off run, also copy each reviewer's `TIER` line into that file as written (Gate 5 reads
every tier recorded there: a change with no logic must be cosmetic in all of them).

## Judge the findings — dismissal costs evidence

Show every finding as the reviewer wrote it, unsoftened, with your verdict beside it. For each:

- **Fix it**: each fix its own edit, re-checked with `ped_check_errors`; or
- **Refute it** with the exact live read that shows it is wrong (quote it); or
- **Escalate it** to Josh under `# Questions`.

**A fix that changes logic is re-run in the app before it counts as fixed.** A clean error check
says the model compiles, not that the path still works. Whether a fix changes logic is decided
by `rules/logic-or-wording.md` (in the suite's folder): a microflow, nanoflow, expression, rule or
data source is logic; wording and styling aren't; when in doubt, it's logic. Such a fix is fixed
only once the app has been saved, restarted on it (the ways `gate-5-prove` step 1 starts the app:
`app-run.mjs --restart`, or `run-app.ps1 -Action stop` then `-Action start`) and the path the fix
touches clicked through in the running app, as the role that uses it (the browser tools, or a
short `screen-demo` script). Its verdict names **the path run and what was seen**:
`fixed, re-run: <path, as which role> — <what the app did>`. Where Claude can't run the app
(`allowRunApp` off, or no local run it can drive), the verdict is **fixed, not re-run**, with the
clicks that would prove it; those clicks go to Josh's list at Gate 5 (its `NOT RE-RUN` line).
**In a hands-off run**, `role-screens.mjs` only signs in and reaches a screen: it never submits or
saves. It re-runs a fix only when reaching the screen is the whole path. Where the path needs
more (a submit, a save, a step through a flow) and no `screen-demo` script clicked it through,
the verdict is **fixed, not re-run**, and the path goes on Gate 5's `NOT RE-RUN` line. A wording
or styling fix counts once its error check is clean.

The TEXT FILES, HYGIENE and ANONYMOUS ACCESS findings are judged the same way. The DEPLOY list
is not a finding to fix: it goes unchanged into the summary (Gate 6), every item with its who and
where, or `none`.

Never mark a finding "not real" on your own say-so. At levels 4–5, findings you dispute go to
the same workflow with `{"mode":"adjudicate","ticket":…,"projectFacts":… (the same text the reviewers got),"disputes":[{"id":…,"finding":…,
"reviewerEvidence":…,"refutation":…}]}`: one `mendix-agentic:adjudicator` per finding, handed
those three things and nothing else. Its ruling stands unless Josh overrules it.

## Close the review: record the demo

Once every finding is fixed, refuted or escalated, record the change working in the real app
with `mendix-agentic:screen-demo` (the plan's **Demo** line says what to record). Skipped, with
one line saying so, when nothing a user sees changed. Its report feeds Gate 5's SCREENS line.
This is the project's `screenDemo.target` `"app"` (the default): the local app after the work,
which needs `allowRunApp`; without it, say so and list the clicks for Josh instead. With
`"deployed"`, the recording is made in the deployed environment (development, sandbox or test)
once the change is deployed: by `cloud-dev-proof` when `cloud.proofOnDev` is on ("recorded on the
deployed environment by cloud-dev-proof after the deploy"); otherwise say so, and Gate 6 lists it
as owed, to be recorded there once the change is deployed.

Then go to Gate 5. Update the plan's **Status**.
