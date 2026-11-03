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

- Check one document at a time:
  `{"filters": {"documentType": "Microflows$Microflow", "documentNamePrefix": "Main.ACT_Order_Save"}}`.
  A module-wide check lists problems without exact paths.
- Default severity is errors only. Ask for warnings only when Josh asks.
- The tool's own rule: after an error check you get **one** more update to fix the document. If
  errors remain after that, report them and stop.
- **A stale checker is not a verdict** (seen on 11.15.0, Ameristar Orion X). Each result carries
  a `Check ID: N`. If the ID is the same as the previous check's and a write happened in
  between, the result is a snapshot from before that write: its errors and its "No errors found"
  are both untrustworthy. Wait, then check again; it cleared when Studio Pro went idle or a
  dialog was closed. After two stale results, park the document (`scripts/park.mjs`) and carry
  on; `scripts/check-all.mjs` tracks the IDs for a batch of documents.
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
- The log entry: `level` `Error` (or the level the project manual's rule gives),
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
