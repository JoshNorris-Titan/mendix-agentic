# Microflows: creating and changing them

Read this when a change adds or edits a microflow. Mechanics: read Studio Pro's
`microflow-common` skill first (`read_file /skills/microflow-common/SKILL.md`, then the
`rules/`, `layout/` and `recipes/` files it names when they apply). This chapter holds only the
starter's naming and placement rules, the 11.15 traps, and the places where that skill is wrong
for the starter.

**On Studio Pro 11.17 and 11.18** the tools and the create sequence are different (one script tool, no positions, `mf-build.mjs`
in up to three passes): read `studio-pro-11.17.md`, *Microflows* (on 11.18 `studio-pro-11.18.md` too), and Studio Pro's
`microflow-common-auto-layout` skill. The naming and placement rules here still apply; the 11.15 traps don't.

## Before you write

- `ped_find_document` with `documentType: "Microflows$Microflow"` in the target module before
  every create. If the name exists, read it and update it; never create a second one.
- Read before every update, and `ped_get_schema` for every type you send. Never shape a payload
  from memory or from an older version.
- Prefer updating over recreating: a recreated flow is a new document, and every button, page
  and caller that pointed at the old one breaks.

## The 11.15 create sequence (used for every flow on Ameristar Orion X, 11.15.0)

The constructor and the persisted element are different shapes. Constructors are shells:
`Microflows$ActionActivity` takes only `x`, `y`, `caption` (on 11.12.2 to 11.12.9 the position is
`relativeMiddlePoint: {x, y}`; `x` and `y` are ignored there and every object lands at 0,0, SPB-056. From 11.13.0 to 11.16.1 it is
`x` and `y`. `mf-build.mjs` sends the project's own);
`EndEvent` has no return value; `ExclusiveSplit` has no condition. So:

1. Create the outline: parameters, start/end events, activity shells, splits, merges, flows.
2. Read the created flow. Use only that read for indexes.
3. Set the deferred properties at their own paths on the persisted shape:
   `/objectCollection/objects/<i>/action`, `.../returnValue`, `.../splitCondition/expression`.
   Never `set` a whole `/objectCollection/objects/<i>`: that replaces the activity and drops
   its flows.
4. Read again and check.

Traps in the two shapes:

- `parameters` in the **constructor** means canvas parameters (`Microflows$MicroflowParameterObject`).
  `parameters` on the **persisted element** means URL parameters. Real parameters live in
  `/objectCollection/objects`. Never add to the element's `/parameters`.
- Constructor flows use `originId` / `destinationId` with `$id(/objects/N)` and
  `originConnectionSide`; persisted flows show `origin` / `destination` / connection indexes.
- `isErrorHandler` is not in the `SequenceFlow` constructor. Set it on the persisted flow after
  creating it (see `expressions-and-errors.md`).
- Re-read after every add or remove. On 11.12.2 removes did not shift indexes and a nested
  constructor dropped a split's expression; the 11.15 tool description says index shifting is
  handled `(seen on 11.12.2; re-check)`.

## Split writes (seen on 11.15.0, Ameristar Orion X)

- **One add per array per call.** Several adds to the same array in one call land in reverse
  order, and a `$id(/objects/N)` in that same call resolves against the reversed array, so flows
  get wired to the wrong objects. The outline create is the exception: a whole flow's
  `objects` and `flows` sent in one `ped_create_document` built all 11 unit-test flows
  correctly. After it, add one element to an array per call, re-read, and only then reference it
  by `$id` or index.
- **Two-step builds for nested parts.** Set the action first, then its nested lists and options
  at their own paths in a separate operation:
  - a retrieve's custom `range` (offset and amount) and its `sortItemList`: refused when sent
    inside the retrieve action;
  - a Log Message action's template `arguments`: refused inline ("node must be JsonValue"); see
    `expressions-and-errors.md`.
- **Batch creates small.** At most 4 documents per `ped_create_document`. An 11-flow create timed
  out and had landed anyway; re-read and classify, never re-send.

Where the starter's placement goes in a create (shorthand: `[...]` stands for the rest of
`documentContent`, built per the schema). This is the shape of 11.13.0 to 11.16.1; on 11.12.2 to 11.12.9 `returnType` is an object,
`{"type": "Void"}` (a string is refused; `mf-build.mjs --version` builds either, SPB-055):

```text
{"documents": [{"documentType": "Microflows$Microflow", "moduleName": "Main",
  "documentName": "SUB_Order_RecalculateTotal", "folderPath": "500. Order/Flows",
  "documentContent": {"$Type": "Microflows$Microflow", "name": "SUB_Order_RecalculateTotal",
    "returnType": "Void", "objects": [...], "flows": [...]}}]}
```

## Naming: the starter's prefixes win

`microflow-common/rules/naming-conventions.md` lists `CAL_`, `OCH_` and `TEST_`, and
`validation-microflow` adds `BCO_`. **The starter does not use any of them.** Use only:

| Prefix | Use |
|---|---|
| `ACT_` | user action from a button or menu; calls `VAL_`/`SUB_`, holds no business logic |
| `SUB_` | sub-flow; where the logic lives, and what tests call |
| `DS_` | data source for a widget; always bounded (offset/limit plus a separate count) |
| `VAL_` | validation; returns Boolean (see `validation-and-patterns.md`) |
| `NAV_` | menu or navigation target |
| `SCE_` | scheduled event |
| `ASU_` | after startup |
| `WFS_` / `WFA_` | workflow |
| `UT_` | unit test (see `unit-tests.md`) |

Nanoflows: `NACT_`, `NSUB_`, `NDS_`, `NOCH_`. No `ACO_`/`BCO_` (no event handlers), no `CAL_`
(no calculated attributes; a stored derived value has exactly one `SUB_` that recalculates it).
Shape: `PREFIX_Entity_Operation`, for example `ACT_Order_Save`, `SUB_Order_RecalculateTotal`.

## Placement: numbered folders, not per-entity folders

Studio Pro's `folder-structure` skill defaults to one folder per entity with `Events` and
`Pages` subfolders. **Ignore that default.** The starter uses numbered folders, each with
`Flows` / `Pages` / `Popups` subfolders: in `Main`, 100-400 per role and 500-800 per business
object; in `Core`, 900 Administrator, 901 Account, 903 Password, 995 Unit Tests, 996 Test
Utilities, 997 Scheduled Events, 998 Configuration. Run `ped_list_folder` and match the exact
names already there; `folderPath` creates missing folders, so a typo makes a new folder
silently. No `Events` folder: there are no event handlers.

## Rules the starter adds

- Explicit logic: no attribute defaults (set values in the `ACT_`/`SUB_` that creates the
  object), no event handlers, no calculated attributes.
- Data changes go through flows. Every way data gets in (pages, APIs, imports, seeding) calls a
  flow, so validation always runs.
- About 25 elements per flow at most; split the rest into `SUB_` flows. Data changes near the end.
- One commit per object per flow. No commit, retrieve, delete or external call inside a loop
  (`microflow-common` agrees). Bulk work is batched: `validation-and-patterns.md`.
- Flows called from the client need `allowedModuleRoles`; set the narrowest roles.
- Nanoflows hold only client-side work; any rule or calculation lives in a microflow they call.
  Use the `mendix-nanoflows` skill for every one: on 11.18 the connection makes and changes them (and rules), on
  11.12 to 11.17 it can't read or write them.
- Ignore `microflow-common`'s output format ("a single completion line"). The starter's gates
  decide what you report.
- Commits and pushes of the app: `vc_commit` then `vc_push` yourself on 11.17.0, 11.17.1 and 11.18.0 (the guard checks
  first); on any other version the `version-control` skill (`vc.mjs`).

## After the write

1. `ped_check_errors` with
   `filters: {documentType: "Microflows$Microflow", documentNamePrefix: "Main.SUB_Order_RecalculateTotal"}`
   where the check takes `filters`, or
   `documents: [{documentType: "Microflows$Microflow", documentName: "Main.SUB_Order_RecalculateTotal"}]`
   where it takes `documents` (the tool's input schema says which). One document per check gives exact paths. See `expressions-and-errors.md` for what the
   messages mean and the one-fix rule.
2. Lay out the canvas with the `mendix-microflow-format` skill. Pass this app's port (the
   skill's default is another project's). It was written against 11.12.2 shapes
   (`relativeMiddlePoint`); check its output against an 11.15 read before applying it
   `(seen on 11.12.2; re-check)`.
