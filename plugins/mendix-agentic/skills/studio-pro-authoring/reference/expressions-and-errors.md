# Expressions, variables, error checks and error handling

Read this when you write an expression or a variable in a flow, when `ped_check_errors` reports
something you need to decode, or when a flow calls anything that can fail outside the app.
Mechanics: read Studio Pro's `microflow-expressions` skill for expression syntax and functions,
`microflow-xpath` for retrieve constraints (`read_file /skills/<name>/SKILL.md`), and
`microflow-common/references/variable-scope.md` for scope. This chapter holds the traps and the
starter's error-handling convention.

## Expression traps

- Negation is `not($IsActive)`, with brackets. Division is `div`, not `/`.
- Associations are always qualified in a path: `$Order/Main.Order_Customer/Name`.
- Enumerations in an expression are qualified values: `$Order/Status = Main.OrderStatus.Open`.
  A split on an enumeration needs a flow per value plus `(empty)`; case values use the bare
  name (`Open`). XPath constraints are different: see `xpath.md`.
- Check `empty` before reaching through an object: `$Order != empty and $Order/Total > 0`.
  Only `=` and `!=` work with `empty`.
- A populated string is `$X/Name != empty and trim($X/Name) != ''`.
- Expression strings in JSON payloads: single quotes inside, so `"'Order ' + $Order/Number"`.
- Tests and logic must not depend on the clock where it matters: pass a reference date in
  rather than reading `[%CurrentDateTime%]` deep inside a `SUB_` you want to test.

## Variable traps

- A Create Variable activity cannot hold a list. Get a list from a parameter, a retrieve or a
  Create List action.
- Retrieve, Create Object, Call Microflow and Call Java Action each create their output
  variable. Do not create the same name first with Create Variable: that is a duplicate.
- To change a variable later, use Change Variable, never a second Create Variable.
- A variable created inside a split branch is invisible after the merge. Create it before the
  split and change it inside.
- Loop variables exist only inside the loop.

## `ped_check_errors`

**The argument depends on the Studio Pro version** (`studioProVersion` in
`.claude/mendix-project.json`). Proven with `filters` on 11.15.0 to 11.16.1 and with `documents` on 11.12.2 to 11.14.0; 11.17.0 to
11.18.0 have no `ped_check_errors` and take the script command `(check-errors :type <Type> :document <Module.Name>)`
(`studio-pro-11.17.md`). On any other version, or with
none set, read the tool's own input schema and use the shape it asks for):

| | It takes `filters` | It takes `documents` |
|---|---|---|
| One document | `{"filters": {"documentType": "Microflows$Microflow", "documentNamePrefix": "Main.ACT_Order_Save"}}` | `{"documents": [{"documentType": "Microflows$Microflow", "documentName": "Main.ACT_Order_Save"}]}` |
| A domain model | `{"filters": {"documentType": "DomainModels$DomainModel", "documentNamePrefix": "Main"}}` | `{"documents": [{"documentType": "DomainModels$DomainModel", "documentName": "Main"}]}` |
| Several documents | one call per document (a module name as the prefix covers the whole module, without exact paths) | one call with several entries |
| The whole app | `{}` (no filter) | **none**: see *The whole-app check by mx check* below |
| A name that doesn't exist | answers `No errors found.` (so check the name first) | answers `Could not find '<name>'`: a failure, not a pass |

Where it takes `documents`, `filters` and `{}` are input errors, and `documents: []` answers `No errors found.`
having checked nothing, so it never counts. A page is `Pages$Page` in either shape.
`scripts/check-all.mjs` picks the shape from the version.

**The whole-app check by mx check** (where the check takes `documents` and a step asks for the whole app clean: the starter's
setup, turning on OQL v2, a release runbook) is `mx check` on the saved model, through the suite's script
(SPB-075):

```
node "${CLAUDE_PLUGIN_ROOT}/skills/studio-pro-authoring/scripts/mx-check.mjs"
```

It runs the project version's `mx.exe` (or `MENDIX_MX`) on the workspace's `.mpr`, one run for every
document, including the types the 11.12.6 connection can't check (layouts, snippets, nanoflows, scheduled
events, module security). It needs no connection and works while Studio Pro has the app open (11.12.6, about
10 s on the throwaway). `CLEAN` (exit 0) is the whole **saved** model clean, nothing more; `ERRORS n` (exit 1) lists each
`[error] [CE....]` line, and names Josh's Studio Pro step for `CE0066` (Update security) and `CE0463`
(Update all widgets); anything else (exit 2) is not a pass. It reads the **saved** model only, on every
version: an edit not yet saved in Studio Pro isn't in it (Josh's own unsaved hand edits included, on 11.12.6
too), so save everything first. Where a write saves itself (`savesWrites` in `lib/studio-pro-versions.mjs`) every connection write reaches the disk; elsewhere (11.12.2,
say) an update waits for a save, so it refuses (`NOT SAVED`) while the hooks' write log holds a connection write (a project-level one with no
document name included, such as turning on OQL v2) made after the last `save-app.ps1` attempt that saved. The
`.mpr`'s own time doesn't count (a later create or a checkout moves it while an update is still unsaved), nor does
a failed attempt. Save with `skills/autonomous/scripts/save-app.ps1 -Mpr <the .mpr> -StateDir <workspace>\.claude\state`
and run it again. If `save-app.ps1` answers `not confirmed` because File > Save All is greyed out (nothing unsaved),
run `mx-check.mjs --saved-confirmed`; any other `not confirmed`, use the fallback below; never pass
`--saved-confirmed` otherwise. That guard sees only connection writes the hooks recorded, not script or hand
edits, so passing it is no proof the model is saved; the script's `NOTE` line says so on every version.
`UNKNOWN`: check that `studioProVersion` (and `MENDIX_MX`, when set) is the version that last saved the app,
since `mx` can't read another version's `.mpr`; if they match, use the fallback below. A known gap: a private constant with no value entered is not an `mx check` error,
though Studio Pro's commit check counts it as one (`version-control`).

**Only when `mx-check.mjs` can't run** (it says `MX MISSING`, `MX FAILED`, `UNKNOWN` with the versions matching,
or `NOT SAVED` after a `save-app.ps1` "not confirmed" that isn't the greyed-out Save All, or the installed suite
doesn't have it yet: from the starter, `suite.mjs` answers `REFUSED`), fall back to the live model, naming every
document, as the starter's *The whole-app error check* (`new-mendix-project/reference/manual-steps.md`)
does: for each module `list_modules` shows (except `System`), list its documents from disk
(`node "${CLAUDE_PLUGIN_ROOT}/skills/studio-pro-authoring/scripts/read-unit.mjs" --list <Module>`; on 11.12.6
disk matches the model after every write), and send each row as one `{documentType, documentName}`
entry: the domain model (`<Module>.(unnamed)`) as `{documentType: "DomainModels$DomainModel",
documentName: "<Module>"}`, a page listed as `Forms$Page` as `Pages$Page`, and leave out what the
11.12.6 connection can't read (module security, module settings, nanoflows, scheduled events,
snippets and layouts, `tested-limits.md`; say which types were left out). It is clean only when
every batch answers `No errors found.` Batches of 20 entries passed on the SPB Starter, but on Titan
Time (11.12.6, 2026-12) 7 batches of 20, 140 documents, timed out at the connection's 30-second
limit and had to be re-checked one document at a time: on a large app, expect slow and partial.
**QA doesn't use this sweep.** Its whole-app check is the local build and start, which refuses
while any document has an error (`qa-tester`, step 1); every document written was already
checked after its write.

- Check one document at a time where you can: a single document gives exact paths, and a
  module-wide check (11.15) lists problems without them.
- Default severity is errors only. Ask for warnings only when Josh asks.
- The tool's own rule: after an error check you get **one** more update to fix the document. If
  errors remain after that, report them and stop.
- **A stale checker is not a verdict** (seen on 11.15.0, Ameristar Orion X). Each result carries
  a `Check ID: N`. If the ID is the same as the previous check's and a write happened in
  between, the result is a snapshot from before that write: its errors and its "No errors found"
  are both untrustworthy. Wait, then check again; it cleared when Studio Pro went idle or a
  dialog was closed. When the errors stay and a re-read shows the document no longer has them,
  park it (`scripts/park.mjs`) and carry on. A write that changed nothing leaves the ID as it was
  too, so the hook and `scripts/check-all.mjs` say so once for a write and still show the errors.
- **Clean answers just after Studio Pro opens clear nothing by themselves** (SPB-293): they can come
  before its checker has looked at the last change. The hook compares them with `mx check` of the
  saved app and says what to do, as a rule to run the same check once more. `scripts/check-all.mjs`
  does all of that by itself. How long that goes on: `scripts.md`, *check-all.mjs*. Check IDs start
  again from 1 when Studio Pro is reopened, so an ID is only compared within one Studio Pro.
- The starter's Stop hook blocks finishing while a write has no clean check of that document
  after it. A write that timed out may still have landed: check it anyway.
- The check sees Studio Pro's live model. Anything on disk shows the last save only.

## What the messages mean

Codes `(seen on 11.12.2; re-check)`; the message text is what to match on.

| Code / text | Usual cause |
|---|---|
| CE0117 "Error in expression" | bare association name, bare `not x`, `/` for division, wrong type |
| CE0053 "Selected type is not allowed" / CE0038 "value required" | Create Variable used for a list or with no initial value |
| CE0111 duplicate variable | Create Variable before an action that already creates that name |
| CE0105 "cannot be the last object of a flow" | a path that does not reach an end event or merge |
| CE0104 "Action activity is unreachable" | an activity with no incoming flow |
| CE0008 "No action defined" | an activity shell whose `action` was never set (11.15 creates shells) |
| "The '(empty)' condition value should be configured…" | enumeration split missing its `(empty)` flow |
| "flow not accepted" on an end event | two flows into one end event; add an `ExclusiveMerge` |
| CW0094 variable never used (warning) | a parameter or variable nothing reads |

## Error handling convention (starter rule)

Every call that leaves the app or runs Java (REST, web service, external action, Java action)
gets a custom error handler. Nothing else needs one; the default (`Rollback`) is fine there.

- Set the action's `errorHandlingType` to `Custom` (rolls back) or `CustomWithoutRollBack`
  (keeps work already done, for example an audit row). **Never `Continue`**: it hides the
  failure and carries on as if the call worked.
- The handler path logs, then ends: a Log Message action, then an `ErrorEvent` (re-raise) or an
  `EndEvent` that returns a failure value the caller checks.
- The log entry: `level` `Error` (or the level the project's own rules give),
  `includeLatestStackTrace: true`, and a message that names what failed and includes
  `$latestError/Message`. The `node` is a quoted string from the project's fixed list of log
  nodes, and every node starts with the module name, for example `'Main.OrderSync'`.
- Never put an assertion or other logic you need to see inside a handler: it can swallow it.

Over the connection (11.15 schema read; writes not yet tried): the handler is an ordinary
`Microflows$SequenceFlow` from the action's activity to the log activity. Create it, read the
flow back, then set its `isErrorHandler` on the persisted flow:

```json
{"path": "/flows/4/isErrorHandler", "operation": {"type": "set", "value": true}}
```

and set the action's handling on the activity:

```json
{"path": "/objectCollection/objects/3/action/errorHandlingType",
 "operation": {"type": "set", "value": "Custom"}}
```

Get the `LogMessageAction` constructor schema before setting the log action; its message is a
`Microflows$StringTemplate` with `text` and expression `arguments` (`{1}` placeholders).

**Log template arguments go in after the log action is set** (seen on 11.15.0, Ameristar Orion
X). Sent inside the action they are refused ("node must be JsonValue"). Set the action with an
empty `arguments` list, re-read, then add the arguments one per call (several adds in one call
land reversed, so `{1}` and `{2}` swap):

```json
{"path": "/objectCollection/objects/5/action/messageTemplate/arguments",
 "operation": {"type": "add", "value": {"$Type": "Microflows$TemplateArgument",
   "expression": "$latestError/Message"}}}
```

Read the template back and check each `{n}` matches its argument (shape confirmed with
`ped_get_schema` on 11.15.0; the object index is illustrative).
