# Steps D and E: closing the gaps, and the report

Ported from Titan Time's `pre-commit-check` Steps D and E and its output format, with the e2e
parts removed.

## Step D — write the tests (no ask)

Fix what Check A found BROKEN or STALE, and write the tests for what it found MISSING, without
waiting to be asked. Then report what you wrote.

**Not on a project with `tests.unit: false`.** There, write no test and propose none; list the
clicks Josh should try in the running app to prove each new behaviour instead, under `D`.

### D1 — decide what deserves a test

- **If you cannot write an assertion that would have failed against the old behaviour, do not
  write the test.** Say so. A test that passes either way costs maintenance forever and buys a
  false green; it is worse than the honest gap.
- **Test the `SUB_` that holds the logic, not the `ACT_` wrapper.**
- One behaviour per test. Four consequences are four tests.

### D2 — placement and shape

- The folder `tests.unitFolder` names, then `<Subject>`, where `<Subject>` mirrors the top folder
  of the flow under test without its number (on the starter's layout, module `Core`:
  `500. Order` → `995. Unit Tests/Order`). Match exact folder names with `ped_list_folder`.
  No `tests.unitFolder` on a project that isn't starter-style: propose the module and folder to
  Josh before the first test (a hands-off run parks), unless its existing `UT_` tests show where.
- Name `UT_<FlowName>_<Behaviour>`, for example `UT_SUB_Order_Recalculate_SkipsCancelledLines`.
- No parameters; returns nothing.

### D3 — never write a BLIND test

- **Call the flow.** The expected value comes from the flow's behaviour, never from a constant
  copied out of it.
- Where the flow's arithmetic is the point, drive it with data either side of the boundary: a
  row that must be picked and a row that must not.
- Ask the Check A question of your own test: *if someone edited that literal in the flow, would
  this test go red?* If not, it is blind.

### D4 — assertions and fixtures

The fixture rules in `change-set-and-tests.md` are binding, above all never committing an
account. A Report Step before every assertion; nothing asserted inside an error handler; a Void
test that asserts nothing passes unconditionally.

### D5 — mechanics

Read `studio-pro-authoring/reference/unit-tests.md` and Studio Pro's `microflow-unit-testing`
skill. `ped_find_document`, then `ped_get_schema` for every activity type in one call. 11.15
constructors are empty shells: create the outline, then set each action, condition and return
value at its own path; re-read the flow and confirm every sequence flow's origin and
destination. Format with `mendix-microflow-format`. Prefer a fresh flow over restructuring a
large one in place.

### D6 — validate and be honest

1. `ped_check_errors` on the test: clean, or it is not done.
2. Re-read it and confirm: it calls the flow; it could go red; a Report Step before every
   assertion.
3. Run it (`run-unit-tests.mjs --expect <name>`). Until it has run, it is **written but
   unproven**, never coverage. A test that ran and passed is "passed, red unproven" unless you
   actually saw it fail against a broken version of the flow; then it is **shown red**.
4. **Show it red**: break the flow on purpose (one edit to the literal or condition the test is
   about), restart the app so it runs the broken flow, run `run-unit-tests.mjs --expect-red
   <name>` and quote its `SHOWN RED` line, then put the flow back, restart again and run clean
   (`gate-5-prove` step 5 has the commands, and the hands-off exception). `NOT RED` means the test is blind: rewrite it. A test that
   was never shown red is not evidence the change works, however green it is.

## Step E — write the docs Josh picks

Present Check B's gaps (DRIFTED, NO DOC, NEEDS UPDATE), take his selection, build only that.

- **E1 — in the model first.** A `Documentation` value on every new microflow, page, entity and
  enumeration saying what it is for. A free-floating annotation at the start of any microflow
  over about 10 activities or 2 decisions. These cannot drift away from the logic the way a file
  can.
- **E2 — what not to create.** No per-element doc files; no plan written after the fact; no
  dates in the names of lasting docs; extend an existing doc rather than adding one.

## Report

```
CHANGE SET  (from changes.json or change-set.mjs + this session's writes; saved | NOT RUN: waiting for a save)
  <element>  <added|modified|deleted>  — <one line>
  NOT IN PLAN  <element> — <who changed it, if known>

L. LINT AND PROJECT CHECKS   (project-checks.mjs)
  LINT     <off | n new finding(s) on this change | clean | CAN'T TRUST / NOT RUN: why>
  FINDING  <rule> <element> — <text>          (each one a BLOCKER)
  PASS / FAIL  <check name> — <command; the end of its output when it failed>

A. UNIT TESTS   (or: none (this project has no unit tests))
  BROKEN   Core.UT_x — <why, what it needs>
  STALE    Core.UT_y — asserts <old>, should assert <new>
  BLIND    Core.UT_z — restates <literal>; green regardless of this change
  MISSING  <flow> — no test calls it
  OK       Core.UT_w — <what it still proves>
  Suite:   <run-unit-tests.mjs output lines | NOT RUN: why>

B. DOCS
  DRIFTED      <element> Documentation — says <x>, the logic does <y>
  NO DOC       <element> — new, no Documentation
  NEEDS UPDATE <file> — <what to add>   (register rows missing are BLOCKERS)
  CLEAN        <files checked, no hits>

S. SECRETS
  <BLOCKER constant/configuration — what kind of value, never the value | none found, with what was read>

K. COMMIT KEYS
  <the script's COMMIT KEYS line> ; MISSING <hash> <subject> for each

DOC GAPS   (Josh picks)
  DOC   <element or file> — <what>
  DECLINED / NOT WORTH IT  <gap> — <why>

D. TESTS WRITTEN   (or, with tests.unit false: CLICKS TO TRY — <role>: <page> → <what to do> → <what to see>)
  Core.UT_<Name> — asserts <x>; check clean; <passed (output line) | written but unproven>; <shown red | red unproven>
  DECLINED  <gap> — <why: no assertion that could fail>

E. DOCS WRITTEN
  <element or file> — <what>

BOTTOM LINE
  BLOCKERS   — the commit should not go out until these are resolved
  SHOULD FIX — real, not closed by D or E; why it is still open
  NOTED      — known and accepted
  STATE      — saved, uncommitted; manual steps open; commit through the version-control skill once clean (a hands-off run: commit.mjs)
```

Say which channel each piece of evidence came from, and show it rather than claim it.
