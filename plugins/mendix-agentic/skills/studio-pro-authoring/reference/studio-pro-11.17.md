# Studio Pro 11.17: one script tool instead of the document tools

(On 11.18 read this, then `studio-pro-11.18.md` for what differs.)

On **11.17.0, 11.17.1 and 11.18.0** the connection has no `ped_*` tools. Every model read and write is a Lisp script sent to
`lisp_run_script`; pages keep `pg_read_page` / `pg_patch_page` as on 11.15. Everything else in this skill
(read before you update, check after the last write, a timeout is not a failure, the access-rule
procedure, house style) still holds; only the tool and the shapes change. Tested on the throwaway's
11.17 copy: `tested-limits.md`, *Studio Pro 11.17.0*.

Studio Pro's own reference is the resource `mendix://studio-pro/system-prompt` (read it first, as on
every version) and its skills, read with `read_file /skills/<name>/SKILL.md` (the list is in the
resource). Mendix's skills on 11.17 may still show JSON shapes; build the Lisp form from `describe`.

## The jobs, side by side

| Job | 11.15 | 11.17 |
| --- | --- | --- |
| Find a document | `ped_find_document` | `(find-document Microflows$Microflow MyModule)`; a folder: `(list-folder MyModule "Folder/Sub")` |
| Read | `ped_read_document` | `(read (Microflows$Microflow MyModule.ACT_X :depth 4))`; several in one call; a module singleton is `(DomainModels$DomainModel MyModule)`, a project one `(Settings$ProjectSettings nil)` |
| Shape of a type | `ped_get_schema` | `(describe Microflows$Microflow Microflows$ActionActivity …)`: constructors, every time, before building |
| Create | `ped_create_document` | `(create Constants$Constant MyModule "Folder" (Constant 'Name' 'String' 'value'))` |
| Change | `ped_update_document` (JSON-pointer ops) | `(update Type Module.Name (set (id "a1b2") :prop value) (insert (into (id "owner") prop) value) (remove (id "c3d4")))`; ids come from the latest read, the document's own included |
| Delete | (none; Josh in Studio Pro) | `(delete-document Type Module.Name)`: only when Josh asked for that document to go, or it is this ticket's own temporary check (`ZZ_<TICKET>_…`, `unit-tests.md`); the restore point is the whole app |
| Error check | `ped_check_errors` with `filters.documentNamePrefix` | `(check-errors :type Microflows$Microflow :document MyModule.ACT_X)`; neither filter = whole app |
| Save | `save-app.ps1` / Studio Pro's save | not needed: every create, update and delete saves itself |
| Commit, push | From 11.15.0 the same; before, Studio Pro's Commit window (`vc.mjs`) | Claude calls `vc_commit` then `vc_push` itself (`execute_handler`), no window; the guard checks first, the app for errors included, and the suite reports from git after (SPB-153). The server ahead: `vc.mjs` |
| Run the app | `app-run.mjs` | `app-run.mjs` (the `mendix_app` handler; refuses while the model has errors) |

## Traps found on 11.17.0

- **`check-errors :document` is a prefix, and case-sensitive.** A name that doesn't exist, or the wrong
  case, answers `No problems found`. The suite's `check-all.mjs` confirms a clean answer with a read;
  do the same by hand: check the exact name you just wrote, and read it if in doubt.
- **A failed script leaves its earlier writes.** Later forms answer `(skipped)`; nothing rolls back.
  Read what is there before one corrective script. Never resend the whole script.
- **Reads and writes in one script:** writes first, then reads and the check. The suite treats a
  script with any write command as a write (restore point, approval, error check before the turn ends);
  `find-document`, `list-folder`, `read`, `describe` and `check-errors` alone are reads.
  Those five are all of 11.17.0's reads: there is no `(list-documents)` or `(list-modules)` (Studio Pro answers
  `unknown form`), so the suite counts them as writes and refuses them to a review agent. List documents with
  `find-document` or `list-folder`, and modules with the `list_modules` tool (SPB-234).
- **`:check N` stays the same while the model is unchanged.** It isn't a new check id per call.
- **Not reached by the script tool:** nanoflows and scheduled events (use the `mendix-nanoflows` skill,
  and Studio Pro for scheduled events, as on 11.15).

## Microflows

Read Studio Pro's own `microflow-common-auto-layout` skill first (`read_file /skills/microflow-common-auto-layout/SKILL.md`).
Its one rule that changes how the suite builds: **never set positions, sizes or connection sides.** A new microflow is
laid out by Studio Pro when it is created; after a structural update, call the flow's `layout` method in an update of
its own (the skill shows how). The `mendix-microflow-format` skill's own placement rules are for 11.12 and 11.15.

**A new flow from a spec** (`scripts/mf-build.mjs`, same spec as on 11.15) is up to three scripts, each one you send
with `lisp_run_script`:

1. `mf-build.mjs --spec flow.json --out <dir>` writes `create.lisp`: parameters, every object and every flow. Send it.
   A spec with a queued call needs Studio Pro open and `--mcp-port` (or `mcpPort`) even for this step: mf-build first
   reads each called microflow and refuses one that returns a value (SPB-099; not yet run end to end on 11.17).
2. `mf-build.mjs --spec flow.json --update --out <dir>` reads the new flow (read-only) and writes `update.lisp`: every
   action, split condition, return value, the documentation and the allowed roles in one `update`, then the error
   check. Send it.
3. Only when a retrieve has a range or sort, the builder says so: run `--update` again. It writes `finish.lisp`,
   which puts them on the retrieve's source, then the error check. Send it.

Why the passes: 11.17's constructors can't carry an activity's action, a split's condition or an end's return value,
a script's bindings don't outlive it, and a retrieve's range and sort are refused on a source built in the script;
they only go on the source Studio Pro makes for the action. An `update` saves nothing unless all of it succeeds, so a
refused pass leaves the flow as the previous pass left it: read it, fix the cause, run `--update` again (it picks the
pass from what the read shows). `--compare` is 11.12 and 11.15 only; on 11.17 check with `check-errors` and read the
flow with `(read (Microflows$Microflow Module.Name :depth 8))`.

Proven on the throwaway's 11.17 copy (SPB-070): every step kind the builder has (report, assert, call, queued call
with a fixed and an exponential retry, retrieve by query with range and sort, by association, first only, create,
change, commit without events, delete, count, log with arguments, variable, set, split with a merge, ends with return
values, documentation, roles) built two flows that passed `check-errors` and `mx check` with 0 errors.

**Changing an existing flow** (Studio Pro's reference; the suite hasn't tried it yet): read it, `describe` the types you'll build, then one `update` with `insert` for new
objects and flows (bind each new element and use `(id binding)` in the flows), `set` for properties, `remove` for
an element Josh named; then the `layout` call on the objects you added, in its own update; then `check-errors`.

## Security (SPB-071)

**Access rules:** use `scripts/access-rules.mjs` as on 11.15 (`security.md`, *Creating and changing access rules*).
On 11.17 its `plan` reads the rules through a script and prints **one script** instead of `ped_update_document`
calls: a single `update` of the module's domain model that addresses the rule and its members by element id, then
the error check. Send it with `lisp_run_script`, then run `check` as usual. Proven on the throwaway's 11.17 copy: a
first rule (members built from the entity), member rights, add a role, XPath, remove a rule; each `check` OK and
the error check clean; `mx check` 0 errors afterwards.

**Taking a module role off a rule is a Studio Pro step for Josh on 11.17.** A rule's role list holds names, and a
script can't remove one of them (`remove` needs an element id, and a list can't be `set` whole). `plan` prints the
steps.

**Module roles on a user role:** adding one works over the connection:
`(update Security$ProjectSecurity nil (insert (into (id "<userRoleId>") moduleRoles) "Mod.Role"))`, the user role's
id from `(read (Security$ProjectSecurity nil :depth 2))`. Removing one fails the same way as above: it is a
Studio Pro step for Josh (App → Security → User roles → the role → Edit → untick → OK). `security.mjs
user-role-modules` (the model service) is proven on 11.12 and 11.15 only, not yet on 11.17.
A new module role: `(update Security$ModuleSecurity Mod (insert (into (id "<moduleSecurityId>") moduleRoles) (ModuleRole "Name" "description")))`.

## Layouts and snippets (SPB-071)

On 11.17 Claude creates and changes layouts and snippets itself; the `mendix-layouts` scaffold protocol is for
11.12 to 11.15. `(create Pages$Layout Mod "Folder" (Layout "Name" :content (WebLayoutContent :layoutType "Responsive" :widgets (…))))`,
with `(Placeholder :name "Main")` where a page's content goes; a snippet is `(Snippet "Name" "documentation" (widgets…) "Web" (parameters…) ())`.
Change either with `update` (`set` a region, `insert (after (id …))` a widget). A caption inside a layout or snippet
is `(Texts$Text "…")`: a bare `(Text …)` resolves to the Text widget there. Pages then use the layout and the snippet
through `pg_patch_page` as usual. Proven: layout and snippet created and changed, and a page using both, all clean.

**A page changed by a script** (`(update Pages$Page Mod.Page …)`) is kept before, compared after and can be put back, as after
`pg_patch_page`, with its own settings (address, name, pop-up size, class) that `pg_read_page` leaves out. Name it in a command of
its own, never through a `let` around the command: that is refused. What isn't covered, how a deleted page comes back, and what a
rename leaves behind: `studio-pro-11.18.md`, *The page guard covers scripts too*; it is the same here.

## Java actions (SPB-071)

The definition is no longer Josh's step: `(create JavaActions$JavaAction Mod "Folder" (JavaAction "Name" :returnName "Result" :returnType (:type "String") :documentation "…"))`,
parameters with `(insert (into (id "<actionId>") actionParameters) (JavaActionParameter "Name" (:type "String")))`.
A type parameter goes in the create (`:typeParameters ("RecordType")`); a parameter of that type names it by its full id
(`:type "Object" :typeParameterId "<guid>"`, from the model service or `read-unit.mjs <Module.Action> --ids`: the read's short id is refused) (SPB-308, SPB-316).
**Then start the app once and stop it**: only that makes `/javasource/<module>/actions/<Name>.java`; it isn't there after the create, and a
`compile_java` before it makes none and fails over other modules' files (run on 11.17.0 and 11.18.0, SPB-308). After it, write the user code
between the `USER CODE` markers with `write_file`, then `compile_java`. **A failed compile still answers `isError: false`**: read the text, which says
`Compilation failed` with the errors. The first compile took 28 s, close to the connection's 30 s limit; a timeout
there is not a failure, so compile again before concluding anything.

## JSON structures and mappings (SPB-071)

All over the connection: `(create JsonStructures$JsonStructure Mod "Folder" (JsonStructure "Name" "<sample JSON>"))`,
then `(create ImportMappings$ImportMapping Mod "Folder" (ImportMapping "Name" "Mod.JsonStructure"))` (or
`ExportMapping`), then one update calling the mapping's methods: `(call-method (id "<mappingId>") (selectAllElements))`
and `(call-method (id "<mappingId>") (mapAutomatically))`. **Automatic mapping writes the module's domain model** too
(it creates entities such as `Root`, `Line`, with `_1` suffixes on a second mapping); the suite's hooks count the
domain model as written. Rename or reuse those entities before anything depends on them.

**Check in a call of its own after `call-method` or `delete-document`.** A `check-errors` in the same script can
answer for the model as it was before them (seen: an export mapping's same-script check reported problems that a
check in its own call a moment later no longer did; the other way round would pass a broken model). The suite's hooks don't let such a check clear anything and say so.
