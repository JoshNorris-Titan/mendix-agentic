# Studio Pro 11.18: what differs from 11.17

11.18 has 11.17's connection: the same ten tools, model reads and writes as scripts to `lisp_run_script`, pages with
`pg_read_page` / `pg_patch_page`. **Read `studio-pro-11.17.md` first; all of it holds except what is below.** Tested on
11.18.0: `tested-limits.md`, *Studio Pro 11.18.0*.

## Writing scripts

- **`insert (into …)` needs the owner's id, the document's own included:** `(insert (into (id "a1b2") entities) …)`.
  `(into entities)` is refused with "into requires the owner's element ID". Read the document first; its id is the first one
  in the answer. The long form works on 11.17 too, so always write it.
- **A script holds no comments** ("comments are not supported"), and `rename`, `list-documents` and `list-modules` aren't
  commands.
- **`describe` has two kinds:** `(describe Type)` is what you build with; `(describe Type :kind stored)` is what a read shows.
  They differ more than before: build from the constructor, never from a read.
- **A flow reads differently:** its `parameters` and `objects` are two lists of the flow itself, with no object collection
  around them (a loop's body still has one). The suite's scripts read both forms.
- **A whole-app `(check-errors)` just after a big change** can answer "checking is taking longer than usual; continue and
  check again later". That is no result: ask again.
- **Imported (Marketplace) modules are read-only** until Josh turns off *Imported module* in the module's settings. Don't ask
  for that to make a small change: an update of the module replaces it.

## Nanoflows and rules: made and changed over the connection

Both are document types now: `find-document`, `read`, `create`, `update`, `delete-document` and `check-errors` take
`Microflows$Nanoflow` and `Microflows$Rule`. Read Studio Pro's own `/skills/microflow-common/references/nanoflows.md` or
`rules.md` for what each may hold. Convert only to turn an existing flow into the other kind (`mendix-nanoflows`);
it works both ways. In the one imported (Marketplace) module tried, Studio Pro didn't offer it; turning *Imported module* off
in the module's settings may change that (not tried).

An activity, a decision, a loop and an end event carry their content in the constructor, so a flow is **one script**:

```lisp
(create Microflows$Nanoflow Shop "Orders" (let (
  (s (StartEvent))
  (d (ExclusiveSplit "Name filled?" "$Name != ''"))
  (hello (ActionActivity (ShowMessageAction (:text "Hello {1}" :arguments ("$Name")))))
  (save (ActionActivity (MicroflowCallAction :microflowCall (MicroflowCall :microflow "Shop.SUB_Save") :useReturnVariable false)))
  (hide (ActionActivity (JavaScriptActionCallAction :javaScriptAction "NanoflowCommons.HideProgress"
          :parameterMappings ((JavaScriptActionParameterMapping "NanoflowCommons.HideProgress.identifier" (BasicCodeActionParameterValue "1")))
          :useReturnVariable false)))
  (m (ExclusiveMerge)) (e (EndEvent "$Name != ''")))
 (Nanoflow "NACT_Greet" :returnType "Boolean" :parameters ((MicroflowParameterObject "Name" "String"))
  :objects (s d hello save hide m e)
  :flows ((SequenceFlow (id s) (id d))
    (SequenceFlow (id d) (id hello) :caseValue (:enumerationCase "true"))
    (SequenceFlow (id d) (id save) :caseValue (:enumerationCase "false"))
    (SequenceFlow (id save) (id hide)) (SequenceFlow (id hello) (id m)) (SequenceFlow (id hide) (id m)) (SequenceFlow (id m) (id e))))))
```

Then, in scripts of their own: the allowed roles, `(update Microflows$Nanoflow Shop.NACT_Greet (insert (into (id "<nanoflowId>") allowedModuleRoles) "Shop.User"))`,
and `(check-errors :type Microflows$Nanoflow :document Shop.NACT_Greet)`. Studio Pro lays a new flow out itself.

- **A nanoflow calling a nanoflow:** `(NanoflowCallAction :nanoflowCall (NanoflowCall "Shop.NSUB_X" ((NanoflowCallParameterMapping "Shop.NSUB_X.Name" "$Name"))) :outputVariableName "Ok")`.
- **Every parameter of a JavaScript action needs its mapping**, or the check says the arguments "need to be refreshed": read the
  action first for their names.
- **A microflow a nanoflow calls needs an allowed role**, and the error lands on the microflow, not the nanoflow: check both.
- **Changing one:** one `update` that removes the flow where the new step goes, inserts the step and its flows; then the
  `layout` method in an update of its own, exactly as for a microflow.
- **A page button that calls one:** with `pg_patch_page`, its action is
  `{ "$Type": "Pages$CallNanoflowClientAction", "nanoflow": "Shop.NACT_Greet", "parameterMappings": [{ "$Type": "Pages$NanoflowParameterMapping", "parameter": "Shop.NACT_Greet.Name", "expression": "'there'" }] }`.
  A script does it too, with the button's id from `(read (Pages$Page Shop.Order_Page :depth 8))`:
  `(update Pages$Page Shop.Order_Page (set (id "<buttonId>") :action (CallNanoflowClientAction :nanoflow "Shop.NACT_Greet" :parameterMappings ((NanoflowParameterMapping "Shop.NACT_Greet.Name" "'there'")))))`.
- **A rule** is the same with `(Rule "Order_IsBig" :returnType "Boolean" …)` (Boolean or an enumeration only), every end event
  returning the answer. A decision uses it by `(set (id "<splitId>") :splitCondition (RuleSplitCondition (RuleCall "Shop.Order_IsBig" ((RuleCallParameterMapping "Shop.Order_IsBig.Qty" "$Qty")))))`.
- **A step the kind can't hold is refused at the create, and nothing is made** ("The action CommitAction is not supported in
  rules", code CE0009). Move that step to a microflow and call it.

**Microflows from a spec:** `mf-build.mjs` works as on 11.17, passes included. By hand, the one-script form above does for a
microflow too, with `Microflow` for `Nanoflow`.

## Pages

`pg_read_page` gives a page in a new shape, and `pg_patch_page` takes it:

- The layout and the widgets are under **`layoutCall`**: `/layoutCall/layout`, `/layoutCall/arguments/0/widgets/…`.
- A text's languages are **pairs**: `"translations": [["en_US", "Orders"]]`. Change one with
  `{ "op": "replace", "path": "/title/translations/0", "value": ["en_US", "Orders"] }`. The older
  `{ "$Type": "Texts$Translation", … }` form is still accepted on a write.
- **A caption or text is written whole**, as it reads: `{ "$Type": "Pages$ClientTemplate", "template": { "$Type": "Texts$Text", "translations": [["en_US", "Save"]] }, "parameters": [] }`.
  A plain string, which 11.17 takes under `ct:caption`, is refused with "An element of type 'String' cannot be converted to a 'System.Guid'".
- A path may start at a named widget: `#btnSave/appearance/class`. Prefer it to counting indexes.

**The page guard covers scripts too** (11.17 and 11.18): each page a script updates or deletes is kept before it, compared
after it, and can be put back with `page-guard.mjs revert`, as with `pg_patch_page`. It reads both shapes, and by a script of its own
the page's settings that `pg_read_page` leaves out: name, documentation, address (`url`) and, on 11.17, pop-up size, class and
`excluded`. Those come back by a script that `revert` prints before the `pg_patch_page` call. So that it can tell the
page, give each one a command of its own with the name spelled out, `(update Pages$Page Shop.Order_Page …)`, a `let` inside it; a
script that changes a page it can't name is refused. (A `let` around a `create` is fine.) At most 10 pages in one script: each is read
before and after, within a time limit.

- **A deleted page:** refused unless the page could be kept first. `revert` prints a script that makes it again, empty, in its
  folder; send that, run `revert` again and send what it prints. Buttons that open the page work again;
  it has a new id.
- **A renamed page** (`set … :name`) is followed to its new name, and `revert` gives the old one back. Studio Pro
  changes the buttons that open it along with it. On 11.17 a rename can answer an error (`No unit specified in operations`) or run
  out of time and still go through: look for the page before trying again.
- **A page changed again since:** `revert` lists what changed later and prints nothing to send; `--over-later-changes` goes on.

**Not covered:** snippets and layouts (`pg_read_page` takes pages only), and the pages `batch_translate` and `reset_translations` change.
Read what they touch before and after, and undo it from git.

## Studio Pro's extra jobs (`execute_handler`)

The suite sorts each job into read or write (`lib/handlers.mjs`). `batch_translate` and `reset_translations` change
documents across the app: they get a restore point, and the whole app then owes an error check. **A job the suite doesn't
know counts as a write.**

## Not over the connection

- **Authentication and scheduled events** aren't document types ("is not a document type"): `jobs.mjs` for scheduled events, Studio Pro for
  authentication.
- **Taking a role off an access rule, or off a user role:** as on 11.17, Josh's step in Studio Pro.

## Outside the connection

- **Commit and push** as on 11.17: `vc_commit`, then `vc_push`, yourself. The first commit from a new clone can outlast the
  connection's 30 s, because Studio Pro resets the clone's line endings then (once per clone, any version). The commit is
  there: look in git before anything else, then push. Never commit again.
- **Start Claude from the workspace, never from Studio Pro's own terminal pane.** That pane writes its own `.mcp.json`,
  `CLAUDE.md` and `.claude` into the app's folder and names the connection `mendix-studio-pro`; the suite's checks watch the one
  named `mendix`, so nothing would be checked. If those files are there, `workspace-doctor.mjs` names them.
- **Path length:** Mendix's limit is 177 characters for a versioned app's folder and 210 for a new app's `.mpr` path (11.18 release notes). `upgrade.mjs ready` says so when the app's are longer.
- **`mx module-import` still loses a module's stored ids** (its exit codes changed to 10–15). The suite doesn't use it; don't.
- **Before a project moves to 11.18,** `upgrade.mjs ready` says what to know: that every Send email activity gets *Check server identity*
  switched on, for one. Client certificates work on 11.17 and 11.18: Mendix took its report of a fault there back on 2026-12-23
  (the fault is in 11.12.5 and 11.15.0 only).
