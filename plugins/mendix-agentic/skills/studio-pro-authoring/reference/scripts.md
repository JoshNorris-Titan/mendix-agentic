# Helper scripts for unattended runs

Read this when a step says to run one of these, or when you need to check something without
asking Josh. All live in `scripts/` next to this skill's `SKILL.md` and run with plain Node (22 or
later, no installs). They find the workspace from `CLAUDE_PROJECT_DIR` or the current folder, and
take the port from `mcpPort` in `.claude/mendix-project.json` unless `--mcp-port` is given.
Only `app-run.mjs` changes anything: the running app, and documents left unsaved in Studio Pro, which it saves when Studio Pro asks
before a run (`SAVED` below). `restructure.mjs`
(below) lives in the `autonomous` skill and changes the model.

## read-unit.mjs: read a document from disk

For what the connection cannot read on 11.15: layouts, nanoflows, Java and JavaScript actions,
scheduled events. It decodes `mprcontents/**/*.mxunit` (BSON) and takes module and folder names
from the `.mpr`. On 11.15 disk matches the model after every write.

```text
node read-unit.mjs --layout <Theme>.Layout_Main --expect <starter>/skills/scaffold-theme/reference/layout-specs/Layout_Main.json
node read-unit.mjs --nanoflow Core.NACT_FocusMain
node read-unit.mjs --summary Core.JA_GetObjectKey        (also JS actions, scheduled events, microflows)
node read-unit.mjs Core.ChangeLog_Prune                   (the whole unit as JSON)
node read-unit.mjs --list OrionX_Theme
```

- `--layout` prints the widget tree, one widget per line: type, name, render mode, class,
  caption, action and target. With `--expect` every difference is listed at once (`MISSING`,
  `MOVED`, `EXTRA`, `DIFFERENT`, `ORDER`), then `RESULT matches` (exit 0) or
  `RESULT n difference(s)` (exit 1). The four specs are the starter's (`<starter>` is the mendix-starter plugin's folder), in `scaffold-theme/reference/layout-specs/`; a project not made by the starter writes its own.
- `--nanoflow` and `--summary` on a flow: allowed roles, entity access, return type and each
  action with its target (`JavaScriptActionCallAction -> OrionX_Theme.JS_FocusMain`).
- Java and JavaScript actions: parameters, return type, and `user code implemented (n lines)` or
  `STUB` when the body is still the generated placeholder.
- Scheduled events: microflow, enabled, schedule (`DaySchedule HourOfDay=4 MinuteOfHour=0`),
  start time, time zone. `enabled false` is normal locally; the Portal switches events on.
- `NOT FOUND` (exit 2): the document has not reached disk, or the name is wrong.

## app-run.mjs: run the app and get its URL

Claude runs the app; Josh never presses F5. Needs `allowRunApp: true`.

```text
node app-run.mjs --status
node app-run.mjs --restart --wait login
node app-run.mjs --wait unittests
```

- Without `--restart` a running app is used as it is; run `--restart` after model changes.
- It checks the `mendix_app` handler's actions first, confirms a fresh build under
  `deployment/`, and sends `run` a second time when nothing happens within 60 s (Studio Pro
  ignored a run twice on Ameristar).
- `SAVED: ...`: a document open in a tab was changed and not saved, and Studio Pro asked about it before running. It is
  answered Save and continue, and the run goes on. That saves a person's unsaved edits in those documents too, as
  `save-app.ps1` does. `GONE: ...`: it closed without this script's answer, and the run is watched further.
- `ASKED: ...` (exit 1): a question is open and nothing was pressed: one that was there before the run (a commit and a pull ask
  the same, and answering would send them on), or another one. It has to be answered in Studio Pro first.
- The URL comes from the status's `appUrl`, else the Default configuration's runtime port, else
  8080. The port moves when 8080 is taken (8081 on Ameristar).
- The last line is `URL=<url>`, also written to `.claude/state/app-url` for
  `run-unit-tests.mjs`. Exit 0 up, 1 did not come up (the line before says why), 2 refused.

## mx-check.mjs: the whole-app error check from disk

```text
node mx-check.mjs [--settle 8]
```

- `mx check` on the workspace's `.mpr`, with the project version's `mx.exe` (`MENDIX_MX` when set,
  `lib/mx-path.mjs`). Read-only; no connection needed; works while Studio Pro has the app open
  (11.12.6). The whole-app check where `ped_check_errors` takes `documents`, which has none (SPB-075).
- Waits first for the `.mpr` to be still for `--settle` seconds (default 8, 0 skips, 60 s at most;
  anything else is `BAD SETTLE`, exit 2).
- It checks the saved model only: save everything first. On a version whose writes don't save
  themselves (11.12.2) it refuses with `NOT SAVED` while the hooks' write log holds a connection write
  (a project-level one included, logged as `(project) <type>`) after the last `save-app.ps1` attempt
  that saved. The `.mpr`'s own time and a failed attempt don't count; writes marked failed or refused
  are skipped. `--saved-confirmed` skips the guard: only after `save-app.ps1` answered that File >
  Save All is greyed out, or Josh said everything is saved. On every version it prints a `NOTE` that
  only the saved model was checked: the guard can't see script or hand edits, or Josh's unsaved edits.
  It reads `.claude/state` without creating it.
- Output: an `MX` line, then `CLEAN` (exit 0: a 0 count, exit 0 and no error line), `ERRORS n` with each
  `[error] [CE....]` line (exit 1; `CE0066` adds an `UPDATE SECURITY` line, `CE0463` an `UPDATE ALL
  WIDGETS` line), or `UNKNOWN` (with mx's error lines and last lines; check `studioProVersion` and
  `MENDIX_MX` match the version that saved the app, else the sweep), `MX MISSING`, `MX FAILED`,
  `NO MPR`, `NO WORKSPACE`, `BAD SETTLE`, `NOT SAVED` (exit 2, not a pass).
- Proven on a file copy of the throwaway (11.12.6, `planning/reviews/SPB-075-evidence/`): clean
  0 errors in about 13 s; a deleted microflow still called (`CE1613`) and a changed widget
  definition (`CE0463`) both found.

## check-all.mjs: error-check several documents and catch a stale checker

```text
node check-all.mjs --docs Core.ACT_Account_Create,Core.DS_Account_Rows,Main
```

- One `ped_check_errors` per document. One line each: `CLEAN`, `ERRORS n` (first errors under
  it), `STALE` or `UNKNOWN`; then a JSON summary on the last line.
- After Studio Pro opens, a clean answer can come before its checker has looked at the last change
  (`tested-limits.md`, *The first check after opening*). Until the checker is seen to keep up, a
  clean answer counts only when `mx check` finds nothing in that document in the saved app (12 to
  37 s for a change, as measured) and the check is clean when asked again (`asked again` on its
  line). Errors `mx check` finds in the document are listed as `ERRORS`; those in others on one
  `ELSEWHERE` line, which doesn't count. When `mx check` can't run, can't say where an error is, or
  the app isn't saved, the answer is `UNKNOWN`, NOT CHECKED YET, with what to do.
- The checker is taken to keep up once its number is two past the one after the first `mx check` (as
  a rule the third change), or once a comparison made 5 minutes or more after the open agrees. The
  second is all there is where the check takes `documents` and has no numbers, and for an app without a single
  problem or warning: there every change in the first 5 minutes is compared. From then on Studio
  Pro's answer counts, asked at least 3 s after the last write (the script and the hook wait and ask
  again themselves). A write counts from when it was sent, not from before the checks a write goes through first, and a
  clean answer to a check asked for before it was sent, or while it was still on its way, doesn't clear it. A write
  that timed out, was stopped or was declined at the permission prompt counts as on its way for 20 s after that (Claude Code
  notes a decline and a stop in the same words), and one that never came back for 50 s; one a hook refused holds nothing
  up. Known limit: a write that waits at a permission prompt for more than 50 s is no longer waited for. A clean answer `mx check` shows to be wrong starts this over, and a document
  with an error in the last `mx check` is always compared again. `access-rules.mjs check` does the
  same.
- Where a write can wait for a save (11.12.2 to 11.12.4, 11.13.0, 11.14.0, or a version not in the suite's table), save first;
  the answer says so. `save-app.ps1` finding Save All greyed out will do.
- `STALE`: the error listing repeated the previous `Check ID` although a write was made since that
  number was last seen, so the errors under it are possibly old. It re-checks once after 5 s
  (`--retries`, `--wait`). Run it again: it is said once for a write, as one that changed nothing
  leaves the number as it was, and the errors then listed count. If a re-read shows the document no
  longer has them, park it with `park.mjs` and carry on. The number is shared with the hooks
  (`.claude/state/last-check.json`), by Studio Pro, as it starts again from 1 at each open.
- The call's shape follows `studioProVersion` (`--shape filters|documents` overrides). With `filters`
  a name is a prefix (`Core.ACT_Save` also covers `Core.ACT_Save_All`), and a name that
  does not exist also answers "No errors found.", so spell names exactly. With `documents` each name is
  sent as `documents: [{documentType, documentName}]`: the type is `--type`, else the one the hooks
  recorded when the document was written, and a bare module name is its domain model (a name can
  carry its own type for a mixed list: `Page:Main.Order_Edit,Microflow:Main.ACT_Save`); a name with
  no known type is reported `UNKNOWN` (NO TYPE) and not sent, and `Could not find` is `UNKNOWN`
  (NOT FOUND). 11.12.6 lists errors with no Check ID (`'Main.ACT_Save': - The selected microflow ...`);
  those are `ERRORS`. On any other version, or with none set, it tries `filters` and switches when
  they are refused.
- Exit 0 all clean, 1 errors, 3 stale or unknown.

## mf-build.mjs: microflow payloads from a spec

Builds the two-step payloads every Ameristar flow was built with (`microflows.md`).

```text
node mf-build.mjs --spec work/flows/UT_X.json --out work/flows/UT_X
node mf-build.mjs --spec work/flows/UT_X.json --compare
```

- **The Studio Pro version picks the shapes** (SPB-055, SPB-056): `--version x.y.z`, else the workspace's
  `studioProVersion`. On 11.12.2 to 11.12.9 the return type is an object (`{type: "Void"}`, or `{type: "Object", entity}`;
  they refuse a plain string). There too each object's position is
  `relativeMiddlePoint: {x, y}` (they ignore `x` and `y` and put every object at 0,0; 11.12.2 proven by SPB-134 on
  `tt-proof`). 11.13.0 to 11.16.1 get `x` and `y`. A version the suite isn't proven on is
  asked over the connection: one that takes scripts gets the 11.17 scripts, any other is refused (exit 2) until you
  pass `--version` with the proven version whose shape to build. On those, and when no version is known, the return type stays the
  string `"Void"` with the entity in `returnTypeEntity`.
- **No retrieve range on 11.12.2, 11.12.3 and 11.13.0** (SPB-134 on 11.12.2; the others refuse it too): the retrieve constructor gives the source an "all objects"
  `ConstantRange` that the connection won't replace or clear, drops a `range` put inside the constructor, and turns a
  whole `RetrieveAction` element into an empty by-association retrieve. So there mf-build refuses a retrieve
  with `range` (`CAN'T BUILD on <version>`, exit 2, nothing written); leave the range out (or use `first: true`) and
  set it in Studio Pro.
- **Proven, step kind by step kind** (SPB-056, `planning/tools/prove-mf-build-steps.mjs`, evidence
  `planning/reviews/SPB-056-evidence/`): every step kind (report, assert, plain call with `out`, queued call with
  a fixed retry, retrieve by query with XPath, range and two sorts, retrieve first, retrieve by association,
  create, change with refresh, commit with and without events, delete, count, log with level and two arguments,
  var, set, a split ending in an end with a value, a split that merges), Integer and Object parameters, and
  Integer and Boolean returns, sent over the connection: `mx check` 0 errors and `--compare` matched, on
  **11.12.6** (throwaway) and **11.15.0** (an Ameristar Orion X copy), and on **11.12.2** (`tt-proof`, SPB-134,
  evidence `planning/reviews/SPB-134-evidence/`) with every step kind but a retrieve's range (refused there, above),
  saved with `save-app.ps1`. On 11.12.2 still check the reply text and run `mx check` after `save-app.ps1`.
- **On 11.12.2 the create reaches disk but the updates after it don't** until Studio Pro saves. The after-write
  note hands out `save-app.ps1` there; run it before anything reads the disk (`mx check`, lint, a commit).
- **11.12.2 reports a refused create as a success-shaped reply:** not flagged an error, with
  `Creating documents failed (1 of 1)` / `ERROR: ...` in the text. Read the text, not only the error flag.
- `--out` writes `outline.json` (the `ped_create_document` arguments) and `ops.json` (a list of
  `ped_update_document` arguments: send them in order, one call each). Call 1 holds every action,
  split condition, return value and the documentation. Ranges, sort items, log template
  arguments and allowed roles follow in later calls, never two adds to one list in one call.
- It prints the object indexes the ops assume. Read the flow after the create and confirm them
  before sending the ops.
- `--compare` reads the existing flow (read-only) and lists every place it differs from the
  spec; `RESULT ... matches the spec` means the spec would build that flow. Flow wiring is
  counted, not compared. Where the read refuses `depth` (11.12.6 and 11.12.2) it reads the flow path by path, level by level
  within a budget (`lib/mcp.mjs`: 120 s, with 2000 calls only as a backstop, then a `ReadBudgetError`), and prints
  `READ ... N call(s)`; answers are matched by path, so one the reply leaves out is an error. A position the read leaves
  out is read by path, and one that can't be read is a difference; a read that fails is `NOT READABLE`, exit 2. On 11.15 it
  reads by path what a deep read leaves out (a variable's Integer type, a create's commit "No") before calling it
  a difference (SPB-056).
- Proven by `--compare` against Ameristar's flows: the unit tests, `DS_Account_Rows` (parameter,
  range, sort, roles) and `SUB_ChangeLog_PruneBatch` (log arguments, split, queued call). Sending splits and
  merges from this outline is proven on 11.12.6 and 11.15.0 (SPB-056).
- A call step takes `queue` and, with it, `retry` (`{kind: "fixed", retries, interval, unit}` or
  `{kind: "exponential", retries, initial, max, unit}`; whole numbers, 1 or more). With no `retry` the key is
  left out. Sending a queued call, with and without a retry, was proven on 11.12.2, 11.12.6 and 11.15.0 through
  `mx check` (SPB-051, SPB-055, `planning/tools/prove-mf-build-queue.mjs`). Since then mf-build reads the called
  microflow before it writes (SPB-099, below): that read is proven on 11.12.6, 11.15.0 and 11.12.2 (SPB-134), and a
  queued call through mf-build passes `mx check` on all three again. To put a step in an
  existing flow on a queue, use `jobs.mjs queue-use` (the `autonomous` skill's tools). The called microflow
  or Java action must return Nothing: a queued call to one that returns a value is `CE7033` (microflow) or
  `CE7038` (Java action) at `mx check` (SPB-053). `queue-use` refuses it, and so does `mf-build.mjs` (SPB-099):
  with a queued call in the spec it reads each called microflow's return type over the connection
  (`--mcp-port`, else the workspace's `mcpPort`; read-only) and refuses, exit 2 with nothing written, a value, a
  microflow it can't read, a queued call with `out`, or no port or no connection. **Studio Pro must be open on the
  app, and the port known, to build any spec with a queued call**, even just its `outline.json` (or 11.17's
  `create.lisp`). The read is `/microflowReturnType` by path: proven live on 11.12.6 and 11.15.0 (SPB-099
  evidence) and 11.12.2 (SPB-134 evidence); unproven end to end on 11.17 (there it reads the document through a script).

A spec, for the shape (step kinds are listed in the script's header):

```json
{ "name": "UT_SUB_Migration_HasRun_FalseForUnknownName", "module": "Core",
  "folder": "995. Unit Tests/Migrations", "documentation": "...",
  "steps": [
    { "kind": "report", "message": "Call SUB_Migration_HasRun with ut-migration-unknown" },
    { "kind": "call", "microflow": "Core.SUB_Migration_HasRun",
      "args": { "MigrationName": "'ut-migration-unknown'" }, "out": "HasRun" },
    { "kind": "report", "message": "Verify it returns false" },
    { "kind": "assert", "name": "Unknown migration has not run", "expression": "not($HasRun)",
      "failure": "'SUB_Migration_HasRun returned true for a name never marked applied'" } ] }
```

## ds-smoke.mjs: data-source flows that would fail on security

```text
node ds-smoke.mjs
node ds-smoke.mjs --prefix ACT_
```

- Lists the `DS_` flows in the app's own modules. `OK ... entity access off` is the starter's
  default (`grid-tables.md`). With entity access on, every change, create, commit and delete is
  checked against the entity's access rules for each allowed role; `FLAG` lists each right a
  role lacks. A role from another module is followed through the user roles that hold it.
- `NO ROLES`: a `DS_`, `ACT_` or `NAV_` flow with no allowed roles. `UNKNOWN`: an object whose
  entity it could not tell; check by hand.
- Exit 0 nothing flagged, 1 something flagged, 2 no connection or `READ FAILED`: a domain model that couldn't be
  read (a connection error, or on 11.12.x a path-by-path read past its budget) stops the scan rather than turning
  its entities into UNKNOWN (SPB-056 review). A module with no domain model still gives UNKNOWN.
- A flow that can't be read is `READ FAILED`, exit 2, never counted as flagged. Only the read's own
  `Could not find '<module>'` means a module has no domain model; a path not found part way is `READ FAILED`.
- On 11.12.6 the connection answers "Unknown document type" for `Security$ProjectSecurity` (SPB-056), so the user
  roles come from elsewhere (SPB-136), and a `SECURITY` line first says where:
  1. **The model service** (`--model-app <app>`, default the workspace's `autonomous.app`): the app open through
     the suite with a `modelPort`. Read-only GETs; the model as Studio Pro holds it, unsaved edits included.
  2. **Else the checkout on disk** (`--checkout <dir>`, default the workspace's checkout; MPR v2 only): the last
     save. It says so, and says why the model service wasn't used (no token, refused with its HTTP status, no
     answer within 10 s per request); save in Studio Pro first if a user role's module roles changed since.
     Neither route's errors quote the model service's reply.
  Neither route knows which app it read, so user roles naming a module the `--mcp-port` app doesn't have stop the
  scan with `WRONG APP` (exit 2). A flow role that no user role holds, writing another module's entity, is `FLAG`
  (its rights can't be followed), never `OK`; a flow with any `UNKNOWN` prints `CHECK`, not `OK`. A bare
  `--model-app` or `--checkout` (no value) is a `USAGE` error, exit 2.
  3. **Neither:** `NOT SUPPORTED`, exit 2, before reading any flow, naming why each route failed. Then open the app
     through the suite, or pass `--checkout`, or check by hand: for each `DS_` flow with entity access on, open
     App Security > User roles, note which user roles hold the flow's allowed module roles, and check that the
     entity's access rules give those user roles' module roles every right the flow uses.
  Proven live on the throwaway (2026-12-18): a cross-module flow was flagged the same by both routes. `mx dump-mpr
  --unit-type Security$ProjectSecurity` reads it too, but it is the file again and takes about 30 s, so ds-smoke
  doesn't use it. 11.15 reads it over the connection, as before. `access-rules.mjs` plan and check run on 11.12.6.

## Delete, rename and move: restructure.mjs

The connection has no delete, move or rename. `restructure.mjs` (in the `autonomous` skill's `scripts/`)
does all three through Studio Pro's model service, so the app must be open with the model service on
(a `modelPort` in the workspace's `autonomous` settings). Writes need the build approved, like every model write.

```
node <autonomous scripts>/restructure.mjs plan delete <target> [--replace-with Module.Doc]
node <autonomous scripts>/restructure.mjs plan rename <target> --to <NewName>
node <autonomous scripts>/restructure.mjs plan move   <target> --to Module[/Folder[/Sub]]
node <autonomous scripts>/restructure.mjs apply --plan <file>
node <autonomous scripts>/restructure.mjs undo  --plan <file>
```

`<target>` is a document (`Module.Name`), a module (`Module`) or a folder (`Module/Folder`).

- **`plan` changes nothing.** It reads the whole model at once and prints what happens. Put that output
  in the plan file as printed. It lists:
  - **DELETED:** the target, and for a module or folder everything in it.
  - **DELETED ALONG WITH IT:** a flow, page or snippet that only the deleted things used. The same check
    then runs on what those used. A document marked "used" is never deleted this way.
  - **KEPT, REFERENCE FIXED:** everything still used keeps working:
    - With `--replace-with`, the reference points at the replacement.
    - For a rename or a move, the reference follows the new name. That includes a name used inside
      an expression: an enumeration value (`getKey(Mod.Enum.Value)`), a constant (`@Mod.Const`), in
      an argument, a log node, a header, a condition or XPath. Names are matched as whole tokens
      (`Mod.Enum` never matches `Mod.EnumOther`), and text inside `'...'` string literals is never
      changed.
    - Otherwise the reference is taken out: a call activity (microflow or nanoflow) is spliced out
      of its flow (the flow is joined around it), a button or menu item is removed, a deleted
      snippet is taken off the pages and snippets that show it, and a deleted constant's
      run-configuration values go with it. A deleted task queue is taken off every call that ran on it,
      so those calls run the work right away (SPB-051).
    - A scheduled event that runs a deleted microflow is deleted too and listed under SCHEDULED EVENTS
      DELETED (Josh, SPB-052); `--replace-with` points it at the replacement instead, and stops when the
      replacement takes parameters.
  - **ACCESS CHANGES:** a move to another module maps the allowed roles to the new module's roles with
    the same names. A role that doesn't exist there is dropped and listed.
  - **STOP:** a reference it won't touch because removing it would change what the document is: a home
    page, a layout, a data source, a parameter's type, a menu item with sub-items, a call with more
    than one flow in or out. Also a deleted enumeration or constant still used inside an expression,
    an enumeration that is an attribute's or parameter's type, and a deleted snippet that a layout
    shows. Also two calls to what is deleted that sit next to each other in one flow. When the
    target is a single document, `--replace-with` clears the expression and type ones by
    rewriting the name; it does nothing for a module or folder delete. Otherwise Josh decides.
    `apply` refuses while any is left.
  - **Run configurations:** with `--replace-with` on a constant, a configuration that already
    has a value for the replacement drops the deleted constant's value instead of ending up with two.
  - **Quotes:** only `'...'` counts as a string literal, as in Mendix expressions and XPath. A
    stray `'` in a value hides any name after it from the scan.
- **`apply` makes the change, proves it, and undoes it by itself if it left anything broken** (SPB-041).
  - **Before:** it error-checks every document it will edit (and what a move copies). If one already
    has errors, it refuses and changes nothing (exit 2): it couldn't tell those from errors it made.
    Fix them first. It also refuses (exit 2, nothing changed) a plan with STOP lines, a plan file that
    was applied before (make a fresh plan), and a first write that is refused (the build not approved).
  - It goes in this order: copies (for a move), then the dependents' fixes, then the deletes. Nothing
    ever points at something that isn't there.
  - **After:** it reads the model back for anything still pointing at a gone or old name, and runs
    `check-all.mjs` on every changed document. When a snippet or the app settings are involved (any
    delete, rename, move or `--replace-with` that touches a run configuration), it also runs `mx check`
    before and after and compares them. The connection can't check those (11.12.6: "No API registered
    for unit type 'Pages$Snippet'"); `mx check` reads the saved `.mpr` (it waits ~6 s, takes ~8 s and
    works while Studio Pro is open). Its before and after are compared with renamed or moved names
    followed, so an error a document already had doesn't count as new.
  - **The menu** can't be named to the error check: a removed menu item is checked only by the
    read-back, and the result says so.
  - **A check-all that times out** still counts the `ERRORS` lines it printed before it stopped.
  - **How it ends** (also in the plan file's `outcome` and `why`):
    - **exit 0**, `APPLIED and checked clean`.
    - **exit 1**, `ROLLED BACK`: apply failed partway, something still pointed at a gone name, a
      document had errors, or `mx check` had a new error. It ran `undo` itself; the app is as it was.
      What was found is printed above.
    - **exit 3**, `APPLIED, NOT CONFIRMED`: nothing was found wrong, but a check couldn't answer (a
      stale or unknown error check, no connection, `mx check` didn't run). The change is kept (Josh's
      call, 2026-11-17); tell him which documents to check. `undo --plan` takes it back.
    - **exit 4**, `UNDO INCOMPLETE`: the undo failed too. Close Studio Pro, discard the checkout's
      changes and reopen.
- **Module calls are spaced out** (SPB-098): after a module delete (or, in undo, a module create) the
  next write waits until 15 s have passed, and `apply` and `undo` return only once they have, also when
  they fail, so the checks, a rollback and whatever the session sends next are clear of it too (the
  hang below). A module delete adds up to 15 s to the run.
- **A deleted module's `themesource/<module>` folder** (which the model service leaves on disk) is moved
  out of the checkout into `<plan file>.held/themesource/<module>` (in `.claude/state/`, kept out of
  git). It is copied and recorded in the plan before the checkout's copy is removed; if that removal
  stops partway (a file held open), the folder is put back whole and left in the checkout, and the run
  says so. A hold folder is never written over: a second plan saved to the same file holds into
  `<module>-2`. `undo`, and a rollback, put it back in place of the default folder Studio Pro gives the
  module made again; if that folder has a file the held one hasn't, it is moved aside into the hold
  folder (`SET ASIDE`, with its path), not deleted.
  **Known limit:** a library caller with no plan file holds it in the system temp folder, which a
  cleanup can empty before an undo; the undo then stops with `UNDO INCOMPLETE` naming the folder.
- **Hold folders age out** (SPB-128): each `plan` and `apply` removes, from `.claude/state/`, the hold of
  an apply that was kept (`clean` or `kept-unconfirmed`) 30 days after it finished, and records the date
  in the plan (`holdAgedOut`), so a later `undo` says why the folder can't come back. A hold with no
  files left (an undo already put it back) goes at any age, unless its plan's undo is running or stopped
  short or the plan changed in the last hour. A hold of an apply that never finished, was
  rolled back with a failed undo, or has a folder set aside at undo stays; so does a plan saved outside
  `.claude/state/` with `--out`. A library caller's temp-folder hold goes after the same 30 days.
  `undo` records how it went in the plan (`undoOutcome`: `undoing` while it runs, then `undone` or
  `undo-incomplete`): a hold whose undo is running or stopped short stays, so a retried undo still finds it.
  A plan, or a temp hold with anything in it, changed in the last hour is left for a later sweep (an apply or
  undo in another session may be at it). Known limit: an undo that starts in the instant between the sweep's
  last re-read of the plan and its remove isn't seen; it then stops with `UNDO INCOMPLETE` naming the folder,
  and the sweep's `holdAgedOut` write (a read and rewrite of the whole plan) can also put back what that undo
  saved meanwhile (`recreated`, `reversed`, `undoOutcome`).
- **`themesourceDir` refuses a name that would leave `themesource/`** (`..`, `a/b`, an absolute path), so
  nothing built on it can reach the rest of the checkout.
- **`undo` puts it all back while Studio Pro stays open.** Deleted units come back with their own ids,
  and each change is reversed in reverse order. A module comes back under a new id, with its domain
  model, security and settings refilled and its place in the App Explorer restored. Studio Pro gives a
  few elements inside a custom widget's values new ids; the content is the same.
- **Refused:**
  - A Marketplace module, or `System`, unless named with `--allow-module`.
  - A rename to a name that exists or that has dots or spaces.
  - Renaming a module: the model service answers `MODULE_RENAME_FORBIDDEN`. Josh renames it in
    Studio Pro, whose own rename fixes every reference.
- **Lag:** folders are read from the `.mpr` on disk, which Studio Pro writes a few seconds after a
  change. Plan a folder target only after that, and plan a delete only after that too: a document
  whose folder isn't on disk yet is snapshotted in its module, and undo puts it back there.
- **Captions and other typed text** are never matched as references. A rename or move updates a
  call's caption only when it was exactly the old name; a button or menu caption saying the old name
  stays as typed.
- **Proven on 11.12.6 and 11.15.0** (SPB-037, `planning/tools/prove-restructure.mjs`): delete with
  dependents, `--replace-with`, rename, a move across modules into new folders, a module delete with
  callers in another module, a page used by a menu item and a button, a folder delete. Each case was
  undone exactly afterwards. The refusals were checked too.
- **Also proven on 11.12.6 and 11.15.0 for nanoflows, snippets, enumerations and constants** (SPB-040):
  - nanoflows: delete with dependents (one deleted along, a nanoflow call spliced out), rename, move;
  - snippets: delete while on a kept page (the snippet call removed), rename, move;
  - enumerations: delete with `--replace-with` (rewritten inside an expression), rename, move;
  - constants: delete with a run-configuration value (removed), rename and move (expression and value
    follow).

  Each case had no new `mx check` error and was undone exactly. Also checked: deleting an enumeration
  or constant used in an expression, or a snippet a layout shows, stops the plan. No type had to be
  refused. On 11.15.0 Studio Pro stalled on the model save after the first case in a session, so run
  long restructures one at a time there (SPB-042).
- **Undoing itself proven on 11.12.6 and 11.15.0** (SPB-041; SPB-045 on an Ameristar Orion X copy,
  `prove-restructure.mjs` cases `rollback-wrong-replacement`, `refuse-already-broken`, `checked-clean`,
  with the command's own checks, one case per Studio Pro session): a delete with a
  `--replace-with` that isn't a microflow left the caller with an error, so apply undid itself (exit 1)
  and every touched unit was back as before; a caller already broken was refused with nothing
  written; a clean delete ended at exit 0. On 11.15.0 `check-all.mjs` read `ped_check_errors`' answer
  there (`ERRORS 1 … (Check ID n)` with the error lines) as errors, so the error was named. 11.15.0 also
  hung once on the second of two back-to-back module creates (SPB-042's hang); with 15 s between them the
  case passed.
- **Saving a module's `sortIndex` hangs Studio Pro** (11.12.6, every time): the save never returns,
  Studio Pro's main thread is stuck and MCP stops answering. Undo doesn't put it back, so a module
  brought back sits at the end of the App Explorer. A second `undo` after a half-done one carries on
  from where it stopped (the plan file records progress); that is untested against Studio Pro.
- **Module creates or deletes close together can hang Studio Pro** (11.12.6, SPB-042 and SPB-101, cause
  not found): in rounds of create M, create N, delete M, delete N, a module call never answered in 3 of
  60 rounds: the second create, the second delete, and once a create of the next round 2 s after its
  delete, so it is not only two calls of the same kind. It never stalled in 5 rounds that created a
  module and deleted it straight after (a create and a delete back to back), in 14 rounds with a
  document create, a `check-all.mjs` MCP client or `mx check` between the module calls, or in 6 rounds
  with 15 s between them. The change is made
  (reads show it, the `.mpr` is written that second), but that call never returns, MCP stops answering,
  model-service reads still answer and no dialog is open; it didn't clear in 10 minutes. So, as an
  unproven precaution, **leave about 15 seconds after a module create or delete before the next module
  call** (6 clean rounds prove little at a rate this low), and treat a module call with no answer in 2
  minutes as this hang. Recover by force-stopping Studio Pro, discarding the checkout's changes and
  reopening: anything not yet saved is lost. **Not Studio Pro's failing background `git fetch`, as far as
  can be told** (SPB-101): with the remote given `refs/notes/mx_metadata`, so every fetch succeeded,
  24 rounds didn't stall; without it 1 of 28 did that day. The difference is within chance (a one-sided
  test across all 60 rounds gives about 0.21), and no stall came while a fetch was running (fetches take
  about 1 s, every ~3 minutes; the last one ended 97 s before). A copy's remote still needs that ref for
  Studio Pro's own commits (SPB-072). A
  module deleted through the model service leaves its `themesource/<module>` folder on disk;
  `restructure.mjs` moves it out and waits the 15 s itself (above), so this matters only for module
  calls made some other way.

## Scheduled events: jobs.mjs

The connection can't create, read or change a scheduled event. `jobs.mjs` (in the `autonomous` skill's
`scripts/`) does, through the model service, like `restructure.mjs` (same setup; writes need the build approved).
The flags are in `autonomous/reference/tools.md` (*Scheduled events*) and the script's header.

```
node <autonomous scripts>/jobs.mjs event-new Core.ChangeLog_Prune Core.SCE_ChangeLog_Prune_Guarded --daily 04:00
node <autonomous scripts>/jobs.mjs event-set Core.ChangeLog_Prune --weekly mon,thu --at 05:30 --overlap delay
node <autonomous scripts>/jobs.mjs show event Core.ChangeLog_Prune
node <autonomous scripts>/jobs.mjs rename event Core.ChangeLog_Prune --to ChangeLog_PruneNightly
node <autonomous scripts>/jobs.mjs delete event Core.ChangeLog_PruneNightly
```

- **New events start disabled** and on the app's scheduled-event time zone (`Server`; App Settings,
  `app-settings.md`), so "04:00" is business time once that setting is the business zone. The Portal
  switches events on per environment; add the event's row to the environment register in the same change.
- **Every schedule kind Studio Pro offers:** every N minutes, every N hours, daily, chosen weekdays, a day or
  the first..fourth/last weekday of every N months, a date or weekday of a month every year.
- **Checked before writing:** the microflow exists and takes no parameters, and every number is in range.
  `mx check` does not catch an out-of-range time (a 25:00 event passes it).
- **A folder:** `event-new` creates the event at the module's root. Move it with
  `restructure.mjs plan move <Module.Event> --to "<Module>/<Folder>"`, then apply. `show` prints where it
  sits as `"folder": "<Module>/<Folder>"`, read from the `.mpr` on disk (the model service has no folders;
  Studio Pro writes the `.mpr` a few seconds after the move), or `null` if the `.mpr` can't be read.
- **Proven on 11.12.2, 11.12.6 and 11.15.0** (SPB-052, SPB-055, `planning/tools/prove-events.mjs` and
  `prove-event-commands.mjs`): all eight schedule kinds, every setting, the refusals, rename and delete of an
  event and of the microflow it runs, and a move into a folder; `mx check` had no errors after any step.
- `read-unit.mjs --summary <Module.Event>` reads an event from disk without the model service.

## Also here

- `park.mjs`: park a document the error check cannot clear now (stale checker, waits on Josh).
- The version-control sign-in (`version-control` skill's `vc.mjs`, through `autonomous/scripts/sp-merge.ps1`): Studio
  Pro keeps its sign-in **per version** (one made in 11.12.6 doesn't cover 11.12.2 or 11.17); 11.15.0 asked for nothing
  with a `file://` remote. The Sign In box is found even when it opens inside another window (Rebase, Pull, Commit;
  `ui.ps1` Get-Dialogs, SPB-242) and is cancelled, since only Josh can answer it. On 11.12.2 and 11.17 a cancelled box
  doesn't stop a push, pull, rebase or held commit against a `file://` remote, so `vc.mjs` then waits for git to
  settle (about 60 s, more with a slow server), looks again at Studio Pro's open windows and reports what git shows (`lib/after-sign-in.mjs`, SPB-243): landed after the cancel (not a
  failure), landed but a window left open (exit 1: Josh closes it), committed but not pushed, nothing done (only for a
  box before the step began), nothing yet on a step that had started (Studio Pro may still finish it), or not sure. Details in `tested-limits.md`.
- `mcp-call.mjs <port> tools | <tool> '<json>'`: one raw connection call, for diagnosis.
- `probe-readonly.mjs`, `probe-writes.mjs`: the connection re-test (`tested-limits.md`). Their document reads work on every
  version and say how the connection took them: depth accepted, `DEPTH REFUSED` (its own words) and read path by path, or a script.
- `access-rules.mjs plan --entity Mod.Entity --role Mod.Role [--xpath-is <exact> | --xpath-has <text> | --no-xpath] <change> [--out f.json]`
  and `access-rules.mjs check --snapshot f.json [--expect none]`: read-only helper for one access-rule change
  (SPB-016). Change is one of `--member A,B --rights X`, `--default-rights X`, `--xpath "<new>"`,
  `--create true|false`, `--delete true|false`, `--add-role R`, `--remove-role R`, `--remove-rule`, or `--new-rule` (house style; on an entity that is never
  stored, no `--xpath` and every member named, SPB-275;
  on an entity with no rule yet the member list comes from its own attributes and owned associations; a specialization is refused).
  `--default-rights` above None, `--create true`, `--delete true` and an empty `--xpath` (on stored data) are refused without `--exception "<reason>"`, which is echoed.
  On a first rule, `check` also reports members Studio Pro added that the plan did not send (UNEXPECTED); a generalization it cannot read is refused.
  `plan` matches the rule by roles plus XPath (never position) and members by name, exits 1 listing candidates on
  no or several matches, calls out other roles in the rule, saves a snapshot of every rule and member, and prints
  one `ped_update_document` call per operation. On 11.12.2, 11.12.3 and 11.13.0 remove-rule, member-rights and default-rights
  retire the rule instead (XPath set to `[false()]`, create/delete off, then a corrected copy added; persistent
  entities only, SPB-032), and a retired rule is passed over when another rule also matches; on a version the suite isn't proven on it prints
  Studio Pro steps for every change. It never offers member remove + add. `check` prints
  CHANGED / UNEXPECTED / NOT LANDED keyed by roles + XPath (MOVED for a rule-order change, information only), then runs the error check; exit 0 only when the intended change alone landed and the check is clean.
  Port and version come from `mendix-project.json` (`--port`, `--version` override).
- `probe-access-rules.mjs <port> [--module M] [--entity E] [--roles A,B] [--out f.json]`: the
  access-rule write probe (add, remove, in-place `set` of each field, one member). Writes; only on
  the throwaway or a proof copy (`tested-limits.md`, SPB-015). `--roles` (roles of the
  module itself) is used only where module roles can't be created (11.12.x) and is ignored otherwise.
- `studio-pro-authoring/scripts/run-unit-tests.mjs`: takes its URL from `--url`, then
  `.claude/state/app-url`, then `localAppUrl`, then 8080.
  `--expect-red <tests>` runs against a flow broken on purpose: each named test prints
  `SHOWN RED`, or `NOT RED` when it still passed (the test can't fail). Other failures that run
  are listed as `ALSO FAILED` and don't change the exit code.
- `anon-access.mjs [--base <ref>]`: after a security change, every grant to the anonymous module
  roles (the guest user role's) that existed at `--base` (default the last commit) is still in
  the changed documents: access rules, page and flow roles, the guest user role itself. `LOST`
  lines exit 1; `ADDED` lines are new anonymous access to review. Reads the files on disk, so on
  11.12.2 it sees the last save. Titan Time, 30 commits and 152 changed documents: 3 s.

## which-app.mjs, checkout-current.mjs, workspace-doctor.mjs: the right app, current

Read-only. The first two also run by themselves before a session's first model write
(`hooks/model-preflight.mjs`, run by `hooks/pre-write.mjs`, which also refuses a write when `.mcp.json` points at another port
than `mcpPort`); run them by hand to see why a write was refused. Which app answers is also checked on every
connection call, reads included (`hooks/connection-app.mjs`; "it is this app" is kept a minute, or up to 10 where Windows is slow, so a port
that changes hands is seen within that time; "isn't proven" is a note, asked again at the next call): "BLOCKED: this connection is another app" names the Studio Pro that serves the port and where this app's own answers.

```text
node which-app.mjs           exit 0 proven, 1 another app, 2 not proven
node checkout-current.mjs    exit 0 current or only ahead, 1 behind the server, 2 server not reached
node workspace-doctor.mjs    exit 0 all clear, 1 a warning
```

- `which-app.mjs` proves from outside the app: the checkout's `.mpr.lock` names a running Studio
  Pro, and Windows' HTTP listener table (`netsh http show servicestate view=requestq`) says that
  same process serves `mcpPort`. A Studio Pro serving the port that does not hold this checkout is
  WRONG. Optional checks over the connection: `identity.modules` (each must be in `list_modules`)
  and `identity.marker` (`{ "path": "/theme/web/_instance-id.scss", "contains": "instance: main" }`,
  for a project that already keeps a marker inside its app; the suite never writes one).
- `checkout-current.mjs` compares HEAD with the server's head of the same branch by
  `git ls-remote` (nothing fetched, nothing written) and lists uncommitted files.
- `workspace-doctor.mjs`: the project's ports are unique and not Mendix's own (8080, 8090, plus
  `reservedPorts`); no other workspace this machine knows (beside this one, or listed in
  `%LOCALAPPDATA%\mendix-agentic\workspaces` by `setup.mjs` or `serve.mjs`) clashes over a review
  port; `.mcp.json` points at `mcpPort`; the checkout has its `.mpr` and no
  `CLAUDE.md`, `AGENTS.md`, `.claude`, `.mcp.json`, `.ai-context`, `.cursor*` or Copilot file
  inside it (no checkout folder, with `mpr` empty or only spaces and the starter's ledger `work/setup.md` in the
  workspace, is a new app the starter is still waiting for:
  it warns "app not created yet" and says to create the app in that folder, then run `/new-mendix-project`,
  which resumes from its ledger, `work/setup.md`);
  then **Claude Code trust** (SPB-115, read only): whether `~/.claude.json` trusts the workspace (its own entry,
  in any case, or a folder above it) and whether `trustWorkspace` opts it out: its own `false`, a wrong value, or a
  proof copy (the throwaway, a `*-proof` copy) with it unset. An opted-out workspace that is still trusted warns and
  names every entry that trusts it; the suite never takes trust away, so it says what Josh can remove by hand, and
  that a workspace trusted through a folder above it can't be untrusted on its own. A throwaway or proof copy an
  earlier kickoff trusted now gives that warning. A settings file that doesn't parse warns that kickoff won't trust
  it; not trusted yet, or no Claude Code config, is shown, not warned;
  then `which-app`.

## Launch helpers in open-studio-pro/scripts (SPB-049)

Used by `open-studio-pro.ps1` and `autonomous/scripts/open-app.ps1` through `launch-core.ps1`; run
by hand only to diagnose.

```text
node mcp-ports.mjs                                         { "<pid>": [port, ...] } | {} | null
node hold-mcp-port.mjs <version> <port> <seconds> [<launcher pid>]
```

- `mcp-ports.mjs`: which process serves which MCP port, from Windows' HTTP listener table (read-only;
  `netsh` can take ~25 s, so it is given 60 s). `null` when the table can't be read; the launchers
  also treat `{}` as unknown, and read it up to 3 times before refusing a launch as `UNPROVEN`.
- `hold-mcp-port.mjs`: the port guard of a side-by-side launch. Keeps the version's `McpServerPort`
  at `<port>` in `%LOCALAPPDATA%\Mendix\Settings.sqlite` (only that text of that row, read and written in one
  `BEGIN IMMEDIATE` transaction so no other writer is undone) until the
  port listens (exit 0), the launcher's process is gone (3), `<seconds>` pass (1), or there is no
  `Settings.sqlite` (2; it never creates one). Prints `guard: put back <port> (was <n>)` per rewrite.
- The launch lock: `%LOCALAPPDATA%\Mendix\launch-<version>.lock`, an open file with no sharing held
  by every launch of the version from its re-checks and port write until its MCP answers
  (`Enter-VersionLaunch`). Windows frees it when the holder exits; the file itself stays and means
  nothing on its own. A second launch waits 30 minutes (2 under the input lock), then refuses: a launch can hold the lock for about 26 minutes at the longest.

## page-guard.mjs, role-visibility.mjs: what a page write lost

```text
node page-guard.mjs list [Module.Page]            before-value records, newest first
node page-guard.mjs check Module.Page [record]    live page vs a record (default: the oldest since the last commit)
node page-guard.mjs grid-styling Module.Page      design properties inside Data grid 2 now
node page-guard.mjs revert <record> [--root] [--over-later-changes]
                                                  prints the pg_patch_page call that restores it: only the
                                                  parts that changed since (read live); --root, or no
                                                  connection, gives the whole-page replace. Before it, a
                                                  lisp_run_script call, or ped_update_document calls before
                                                  11.17, for changed settings that call can't write. It says when to run it
                                                  again after that call (up to 11.15, for the title's languages). A page changed again
                                                  since: lists that and exits 1, unless --over-later-changes
node page-guard.mjs self-test
node role-visibility.mjs check [--since ISO] [--allow-stale]
node role-visibility.mjs snapshot <file> [pages] | compare <file> | self-test
```

The records come from `hooks/model-preflight.mjs` (before) and `hooks/after-page-write.mjs`
(after, compared at once). `role-visibility.mjs` reads the compiled build
(`deployment/web/pages/*.js`), so it needs Josh's save and a run; it refuses a build older than the
model unless `--allow-stale`. `check` exits 0 no change, 1 a change or a stale build, 2 when a
written page could not be compared (no build before its first write, or no compiled page now):
NOT COMPARED is never a pass. `check` looks only at the pages
written; after a change to a page's roles, compare a `snapshot` of all pages (`pages.md`). Ported from Titan Time's `check_role_visibility.py`.

## failures.mjs: what keeps failing in this project

`<suite>/lib/failures.mjs` (SPB-193), run in the workspace. The log fills itself: nobody has to remember to write to it.

```
node "<suite>/lib/failures.mjs" [--top 20] [--json]        most frequent first
node "<suite>/lib/failures.mjs" note <id> "<workaround>"   shown with that failure from then on
node "<suite>/lib/failures.mjs" forget <id>                fixed, or no longer true
```

- **What is logged:** a Studio Pro call that failed, one that timed out (its own kind: a timed-out write can still have
  landed), a normal answer whose text says it failed, and a call a suite hook refused. The same failure again raises its
  count. Each has the tool, the kind of document, the error in short form, the Studio Pro and suite versions, the ticket
  (from the hands-off run or the checkout's branch), the first and last time, and how many sessions met it.
- **What isn't:** a question to Josh, the end-of-turn error-check gate, an error check that lists errors, a call Josh
  interrupted, and what a file read returned.
- **What is kept of the error:** its first line, and only words from a fixed list of ordinary error words
  (`lib/failure-words.mjs`), Mendix type names (`Queues$Queue`), error codes, and tool
  parameter names made of those words (`documentName`). Every other word is `…` and every number `N`, so a name, value, path or secret isn't kept. Known
  limit: a value that is itself an ordinary error word ("open", "missing") stays. A `note` is kept as written: put no app data in it.
- **Where:** `.claude/state/failures.json`, at most 150 failures and 100 KB; the least useful go first.
- **Session start** shows up to three that came up three times or more, in two sessions or more, in the last 30 days.
- **Turning one into a fix:** a failure many sessions meet belongs in a ticket for the suite or a row in
  `tested-limits.md`; then `forget` it.

## probe-grid-styling.mjs: re-test the Data grid 2 trap

Writes to the page it is given: throwaway app or proof copy only, with Josh's approval.
`node probe-grid-styling.mjs <port> <Module.Page>` reports WRITE (does a design property inside
the grid stick?) and STRIP (do existing ones survive an unrelated write?), and puts back what it
wrote. Record the lines in `tested-limits.md` for the version.
