# Step 0 and Check A: the change set and the tests

Ported from Titan Time's `pre-commit-check` (Step 0 and A1), with mxcli and the e2e half removed.

## Step 0 — establish the change set (always first)

Everything below iterates over this list; a wrong list makes the whole report wrong.

Sources, in order:

1. **This session's own writes** (on 11.17 and 11.18, every `lisp_run_script` that creates, updates or deletes): every `ped_create_document`, `ped_update_document` and
   `pg_patch_page` call, and the plan's documents list (`work/plans/<TICKET>.md`).
2. **`read_file /version-control/changes.json`** over the connection (where it is there): every changed but
   uncommitted model document with its type, module and status (`Added`, `Modified`,
   `Deleted`), plus changed files. This replaces mxcli's diff; it sees changes made by anyone,
   including Josh's own Studio Pro edits. **It doesn't exist before 11.15**: there, use 3.
3. **The saved model on disk**, every version:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/skills/pre-commit-check/scripts/change-set.mjs" [--base <commit>]
   ```

   Every model document changed since `--base` (default `HEAD`: everything uncommitted), by
   name, with its module, folder and kind, `ADDED` / `MODIFIED` / `DELETED`; a domain model also
   lists the entities and associations added, changed or removed in it; a rename says so, and so does a document
   moved to another folder or module, which changes only the `.mpr` (an `MPR` line says what else changed in it). Then
   every other changed file (`javasource/`, `javascriptsource/`, `themesource/`, `theme/`,
   `widgets/`, `userlib/`) as `FILE`, and its `SAVED` line says when the model on disk was last
   written. It sees Josh's own edits too. Where 2 exists it is a cross-check of 2; elsewhere it is the
   change list.

On 11.12.5 to 11.12.9 and 11.15.0 to 11.18.0 writes save themselves, so there is no saved/unsaved fork: the model on disk is the
model. Say so once. **On 11.12.2 to 11.12.4, 11.13.0, 11.14.0, and on any version the suite isn't proven on, a write may stay in Studio Pro
until it is saved.** Save it yourself before reading 3, with `powershell -NoProfile -File "${CLAUDE_PLUGIN_ROOT}/skills/autonomous/scripts/save-app.ps1" -Mpr <checkout .mpr>` (never ask
Josh). If the save can't be confirmed, report the change list (and every check that reads disk) as
**NOT RUN: save not confirmed**, never as empty. A `SAVED` time earlier than this session's last
write means the save hasn't happened.

Produce a table before going further: element, module, added / modified / deleted, kind. Flag
anything in `changes.json` or `change-set.mjs` that is not in the plan's documents list: either Josh changed it, or
the build went outside the plan. Both are worth saying.

## Check A — tests the change invalidated

### The suite

Not on a project with `tests.unit: false`: it has no unit tests, so Check A reports
`none (this project has no unit tests)` and the sweep moves on.

- Tests live where `tests.unitFolder` says (`"<Module>/<folder path>"`); a starter-style project's
  are in module **`Core`**, folder **`995. Unit Tests/<Subject>`**, with the harness pair in the
  folder root. The examples below use the starter's layout. Discovery is by **name** (`UT_` or `TEST_`), not folder; tests run
  alphabetically; `Setup` and `TearDown` wrap a module's tests.
- Void + no failed assertion = pass. Expected steady state: **0 failures**.
- Count the inventory, never trust a written number:
  `run-unit-tests.mjs --mcp-port <port>` prints `MODEL n UT_/TEST_ microflows`.

### The sweep

For each changed microflow, and each `SUB_` it calls (tests target the `SUB_`), and for each
changed entity, attribute, association, enumeration and constant, by qualified name:

```
node "${CLAUDE_PLUGIN_ROOT}/skills/studio-pro-authoring/scripts/find-affected-tests.mjs" --port <port> <QualifiedName> ...
```

It reads every test over the connection (in `tests.unitFolder`; `--module` and `--folder` override)
and lists which mention each name. Then read each hit
with `ped_read_document` (on 11.17, `(read (Microflows$Microflow Module.Name :depth 8))`); never judge a test by its name. A hit is a lead; the body is the
evidence.

For each changed flow containing a literal (a cutoff, an offset, a threshold, a status value),
add `--literal <value>`: a test that contains the same literal may be restating the flow rather
than calling it.

### Classify every hit into exactly one

| Verdict | What it looks like | What to do |
|---|---|---|
| **BROKEN** | Calls a flow whose parameters, return type or entity members changed; it no longer validates | **Blocker.** `ped_check_errors` shows it. Step D fixes it. |
| **STALE** | Still compiles, asserts the *old* behaviour you deliberately changed | Name the old and the new expected value. Step D updates it. |
| **BLIND** | Passes the logic in as constants instead of calling the changed flow, so it stays green whatever you did | Say so explicitly. A green suite is not evidence here. Step D rewrites it to call the flow, or reports it. |
| **MISSING** | Behaviour changed and no test calls it | Step D writes one, or the report says the change ships uncovered and why. |
| **OK** | Covers the flow; asserts behaviour that did not change | List it: it is the regression evidence. |

**BLIND is the one people miss.** An example: reminder-window tests passed the window
boundaries in as constants, so they covered the selection but not the scheduled flow's `addDays`
arithmetic; editing the flow back to a 24-hour window kept the suite green. Whenever a changed
flow holds a literal, check whether a test holds the same literal.

### Fixture rules to check on every touched or proposed test

- Assert on the outcome the ticket asked for, not on the implementation's shape.
- **Never commit an account** (`System.User` or any specialization): it throws an uncaught
  exception `(seen on 11.12.2; re-check)`. Create without commit, or retrieve one.
- A Create Object's commit setting could not be changed in place; changing it meant removing
  and re-adding the activity `(seen on 11.12.2; re-check)`.
- Only the last Report Step reaches the run output; the failure message does not. A Report Step
  goes before every assertion.
- An assertion inside an error handler is swallowed: the test cannot fail.
- Keep `UT_Harness_RollbackA` / `B` intact: they prove the module rolls back what tests commit.
- Tests never rely on seed data (Core 996) or rows already in the database.

### Running

See the front page → *Running the tests*. If the suite has not run since the change, say so
rather than implying green. Also confirm in the local configuration that
`UnitTesting.FindJUnitTests` is still `False`: when on, discovery found nothing and a run that
reports zero tests is that, not success `(seen on 11.12.2; re-check)`.
