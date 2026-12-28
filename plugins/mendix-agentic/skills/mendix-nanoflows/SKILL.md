---
name: mendix-nanoflows
description: Create or edit a Mendix nanoflow or rule when authoring goes through the Studio Pro MCP server. On Studio Pro 11.18 the server reads and writes them itself. On 11.12 to 11.17 it cannot, so this routes the work through a microflow the MCP server CAN author, then uses Studio Pro's own Convert to nanoflow / Convert to microflow to flip it back, with a pre-flight that catches the flows this must never be attempted on. Use whenever a ticket needs a new NACT_/NDS_/NOCH_/NSUB_ flow, or a change to any existing nanoflow.
---

# Editing and creating Mendix nanoflows through the MCP server

## Which route

| Studio Pro | Make or change a nanoflow | A rule |
|---|---|---|
| **11.18** | **Over the connection**, like a microflow: `studio-pro-authoring/reference/studio-pro-11.18.md`, *Nanoflows and rules*. No conversion, JavaScript actions and calls to other nanoflows included | the same |
| 11.17 | The route below; build the stand-in microflow as `studio-pro-authoring/reference/studio-pro-11.17.md` says | Josh in Studio Pro |
| 11.12 to 11.16 | The route below | Josh in Studio Pro |

On a newer version ask the connection: where `(find-document Microflows$Nanoflow <Module>)` answers with a list, use the
connection. Where it says "is not a document type", use the route below.

On 11.18 convert (`convert-flow.mjs`, below) only when an existing flow has to change kind. Never convert a nanoflow there just
to edit it. What a nanoflow may hold (*Constraints*, below) applies on both routes; over the connection Studio Pro refuses a
step the flow can't hold when you create it.

## Why the other route exists

Before 11.18 the Studio Pro MCP server cannot touch nanoflows. Verified against a live 11.12.2 model:

| Tool | `Microflows$Nanoflow` |
|---|---|
| `ped_find_document` | **rejected** — "Unknown document type" |
| `ped_read_document` | **rejected** — same |
| `ped_create_document` | **rejected** — same |
| `ped_update_document` | **rejected** — same |
| `ped_get_schema` | accepted, but the constructor exposes only `name` |
| `ped_list_folder` | **works** — lists them with type `Microflows$Nanoflow` |
| `ped_check_errors` | **works** — validates by name |

So you can *see that a nanoflow exists* and *validate one*, but you can never read its body
or write to it. Everything below is built around that gap.

The trick that makes it workable: **a nanoflow unit is structurally a microflow unit.** Both
store `ObjectCollection` / `Objects` / `Flows`, both use `Microflows$MicroflowParameter` and
`MicroflowReturnType`. Studio Pro's conversion is essentially a type flip, which is why
round-tripping a nanoflow through a microflow preserves the logic.

Studio Pro offers four context-menu items (right-click in the editor, or on the document in
the App Explorer). Both **Convert** options remove the original, replace it, and **re-point
every usage across the app**, warning you with a *Show usages* button about any usage that
cannot be replaced:

| On a microflow | On a nanoflow |
|---|---|
| Duplicate as nanoflow | Duplicate as microflow |
| **Convert to nanoflow** | **Convert to microflow** |

**You run the Convert yourself; never ask Josh to right-click.** One command does it, with
Studio Pro's own menu item:

```
node "${CLAUDE_PLUGIN_ROOT}/skills/mendix-nanoflows/convert-flow.mjs" --app-dir "<app dir>" <Module.Flow> microflow|nanoflow
```

It saves Studio Pro first (the restore point), refuses a flow that isn't the other kind or
whose new name is taken, runs `scan-nanoflows.py` before any convert to a microflow (exit 1
refuses: Path C), presses Convert, saves again and reads the saved model back. Exit codes:

| Exit | Meaning | What you do |
|---|---|---|
| 0 | converted, and the read-back confirms the new flow exists, the old one is gone and no other flow appeared or went | carry on |
| 3 | Studio Pro warned that some usages can't be re-pointed. It pressed **Show usages**, never Convert; each usage is printed as `USAGE: ...` and **nothing was converted** | stop, give Josh the usage list, ask how to handle them |
| 1 | refused, or failed (the message says which; "Convert was pressed" means check the model before retrying; "other flows changed too" names them: report it, don't retry) | if it couldn't reach Studio Pro or the App Explorer (not open, the row not found), fall back to asking Josh to right-click; otherwise report it |

It finds the document with the App Explorer's own search box, which opens every closed group
and folder on the way, so a flow in a **Marketplace module** (under the App's closed
*Marketplace modules* group) or a closed folder converts like any other (SPB-034). On 11.18.0 an imported module
is read-only and its menu holds no Convert until Josh turns off *Imported module* in the module's settings; then it converts both ways (SPB-308). The box gets
its text back afterwards; the groups and folders the search opened stay open (on 11.17 they
close again, all but the ones around the selected flow). If the search
doesn't bring the flow up under its module, it opens the module's row instead, as before. Only
the App Explorer's own rows are used, paged from the top when a module or flow is below the
first screen. Before it presses Convert it checks that the row it right-clicked is still that
flow, selected and under that module; if the App Explorer changed under the pointer it closes
the menu and converts nothing ("Not converting: ..."). On Studio Pro 11.17 it goes by the flow's own id in the
model, so a folder or another flow of the same name is never taken (SPB-292). It prints the row it right-clicked. It brings Studio Pro to the front and uses the mouse, so
leave the machine alone meanwhile: a window that comes in front closes the menu, and the script then takes the front again and
opens it anew (three tries in all). With one of Studio Pro's own windows open (a question, properties) it stops at once and leaves that window as it is. For a Marketplace module it prints a `WARNING:` line before and after: the
conversion changes the module's own copy, and updating the module from the Marketplace replaces
its documents and undoes it. Pass that warning on to Josh in your report, and record the
conversion so it can be redone after an update.

Studio Pro swaps an `MF_`/`NF_` prefix when it converts (`MF_Save` becomes `NF_Save`); any
other name is kept. Studio Pro opens the new flow in an editor tab, with its "add an activity"
list showing on the flow's line; leave it: nothing in it needs pressing, and the next convert
or save goes through with it open. No confirmation from Josh is needed per conversion: the approved ticket
covers it (SPB-021). Hands-off runs use `autonomous/scripts/convert.mjs` instead, which also
checks that the build is approved.

## Path A — editing an existing nanoflow (default)

1. **Pre-flight — run the hazard scan. Non-negotiable.**
   ```
   python <skill-dir>/scan-nanoflows.py --project "<app dir>" --name <NanoflowName>
   ```
   Exit code 1 means the flow contains a nanoflow-only activity and **must not be converted**
   — go to *Path C*. Exit 0 means it is safe to round-trip. The scan reads `mprcontents/`,
   which is the *last saved* model, so it must run after the save in step 2. Run it, then save
   (step 2), then run it again if anything changed in between.

2. **Save first, yourself:** `powershell -NoProfile -File "${CLAUDE_PLUGIN_ROOT}/skills/autonomous/scripts/save-app.ps1" -Mpr <checkout .mpr>` (never ask Josh). Convert *deletes* the original
   document. If the edit goes wrong there is no nanoflow to fall back to except version
   control, and the usual pre-write checkpoint hook only snapshots the last saved state.
   This save is the restore point.

3. **Convert it to a microflow:** `convert-flow.mjs ... <Module.Flow> microflow` (above). Exit 3
   means Studio Pro listed usages that accept a nanoflow but not a microflow, which would be
   left pointing at nothing: stop and hand Josh the list before going further.

4. **Confirm the flip landed before you write anything.** `ped_list_folder` on the containing
   folder should now report the document as `Microflows$Microflow`. If it still says
   `Microflows$Nanoflow`, the conversion did not happen — stop and ask.

5. **Read and edit it as a normal microflow.** `ped_read_document` now returns the full body.
   Make the change with `ped_update_document` under the usual rules — schema first, minimal
   edit. **Obey the nanoflow constraints below while you do it**, because nothing in the
   microflow-shaped model will warn you.

6. **Finish everything before handing back.** The moment it is converted to a nanoflow you
   lose all read and write access to it. One handoff, not several. Format the canvas with the
   `mendix-microflow-format` skill as part of this step, not afterwards.

7. **Validate as a microflow:** `ped_check_errors` with `documentType: "Microflows$Microflow"`.

8. **Convert it back:** `convert-flow.mjs ... <Module.Flow> nanoflow`, with the same exit-3 rule
   as step 3.

9. **Verify after the flip:**
   - `ped_list_folder` shows the type back as `Microflows$Nanoflow`;
   - `ped_check_errors` with `documentType: "Microflows$Nanoflow"` and the document's name —
     this genuinely resolves and validates the nanoflow (a wrong name, or the same name with
     `Microflows$Microflow`, returns "Could not find", so a clean result is not a false green);
   - ask the user to confirm the Studio Pro **Errors** pane is clean. Your `ped_check_errors`
     is the primary gate, but the pane is the one that sees app-wide usage breakage.

The document keeps its name the whole way through. No suffix, no rename, no deletion, and
Studio Pro maintains the callers in both directions.

## Path B — creating a new nanoflow

1. **Pick the final name up front** — the real `NACT_`/`NDS_`/`NOCH_`/`NSUB_` name, whatever
   the project's convention is. No temporary suffix: there is no existing document to collide
   with, and a suffix only creates a rename step that can be forgotten. (Check the project
   first: names ending in a bare `2` are often real documents, not leftovers.)

2. **Create it as a microflow** with `ped_create_document`, under that final name, in the
   folder the project's structure calls for. Build the whole body — activities, flows,
   parameters, return type — obeying the constraints below.

3. **Validate and format:** `ped_check_errors`, then the `mendix-microflow-format` skill.

4. **Convert it:** `convert-flow.mjs ... <Module.Flow> nanoflow` (it uses Convert, not *Duplicate
   as nanoflow*, which would leave the microflow behind as a stray document).

5. **Verify** exactly as in Path A step 9.

6. **Only then wire it up.** Do not point a page widget at the flow before the conversion:
   `Forms$CallNanoflowClientAction` and `Forms$CallMicroflowClientAction` are different types,
   so a button configured against the microflow will not survive as a nanoflow call.

## Path C — fallback, when the round-trip is blocked

Use this **only** when `scan-nanoflows.py` reports a blocker, i.e. the nanoflow contains
**Call JavaScript action**, **Call nanoflow**, or **Synchronize**. These have no microflow
equivalent, Mendix does not document what *Convert to microflow* does with them, and a silent
drop is both plausible and unrecoverable.

1. **Read the existing flow without converting it:** ask the user for *Duplicate as
   microflow* (the original is untouched), then `ped_read_document` the duplicate — a faithful
   live read. (Still needed on Studio Pro 11.15.0: the connection reports
   `Microflows$Nanoflow` as an unknown document type.)

2. **Build a proxy microflow** carrying the content, under the target name plus an
   unmistakable temporary marker — `<Name>__MFTMP`, never a bare trailing `2`.

3. **Leave the blocking activities out**, and tell the user exactly which ones and where they
   belong. They add those by hand in Studio Pro after the conversion.

4. **Convert the proxy to a nanoflow, then transplant the usages.** This is the expensive part
   the round-trip avoids, and it is the user's work in Studio Pro: the old nanoflow's callers
   do not follow a delete-and-rename. Give them the usage list up front — right-click the old
   nanoflow → *Find usages* — so nothing is missed, and have them re-point each one before
   deleting the original.

5. Verify as in Path A step 9, and confirm the temporary document is gone.

## Constraints you must respect while the flow is a microflow

Nothing here produces an error while the document is microflow-shaped. Every one of them
becomes an error, or a silent behaviour change, the moment it is converted.

**Activities that a nanoflow cannot hold.** Do not put any of these in a flow destined to
become a nanoflow:

- Call Java action
- Download file, Show home page, Synchronize to device
- Send email
- Generate document
- Call ML model
- All integration activities: Call REST service, Send REST request, Call web service, Call
  external action, Import with mapping, Export with mapping, Query external database
- All metrics activities: Counter, Increment counter, Gauge
- All workflow activities
- External object activities: Send external object, Delete external object
- The **Error event** — nanoflows have Start, End, Continue and Break only

**Log message: avoid it too.** On 11.18.0 it does convert, and the nanoflow checks clean, but its log node name is lost: after
converting back to a microflow the step's `node` has to be set again (until then it is an error, CE0098).

**Activities that only a nanoflow can hold** — never add these to a proxy microflow, and treat
them as round-trip blockers in an existing nanoflow: Call JavaScript action, Call nanoflow,
Synchronize.

**Expressions.** This is the single likeliest mistake, because it validates clean right up
until conversion. Nanoflows do not support:

`$currentUser` · `$currentSession` · `$currentDeviceType` · `$latestHttpResponse` · `$latestSoapFault`

If the logic needs the current user, retrieve it some other way or push that part into a
microflow the nanoflow calls.

**Error handling.** Nanoflows allow only `Abort` and `Custom without rollback`; microflows
allow `Rollback`, `Custom` and `Continue`. Note the values the scan reports *before* the
round-trip and check them afterwards. PED cannot `set` `errorHandlingType` — it only takes at
creation — so if a conversion does not restore the original values, only the user can fix
them in Studio Pro. Say so rather than trying.

**Semantics that survive the model but not your reasoning.** Do not restructure a proxy "the
way a microflow should look":

- Client actions in a nanoflow execute *immediately*. A `Show page` in the middle of a
  nanoflow opens there and then; in a microflow it is deferred until the flow returns.
  Reordering activities can therefore change what the user sees.
- Nanoflows are not transactional. Nothing rolls back on error, so a half-finished sequence
  of changes stays half-finished.
- List changes made in a sub-nanoflow are not reflected in the caller.
- Every database activity in a nanoflow — Create, Commit, Retrieve, Rollback — is its own
  network round-trip. Adding a retrieve inside a loop is much more expensive here than the
  same edit in a microflow.

**Module scope.** Edit only user-writable modules. A large share of the nanoflows in a mature app
belong to Marketplace modules — half of them (43 of 86) in the project this was built against.
PED refuses to write those, so Paths A and B can't edit them. `convert-flow.mjs` can convert one
(SPB-034), but the conversion is lost on the next module upgrade (its `WARNING:` line says so), so
convert a Marketplace flow only when the ticket asks for that flow to change kind.

## Verification summary

| Question | How |
|---|---|
| Does this nanoflow contain a round-trip blocker? | `scan-nanoflows.py --name <Name>` (last saved state) |
| What does this nanoflow currently do? | round-trip it, or *Duplicate as microflow*, then `ped_read_document` |
| Did the conversion happen? | `convert-flow.mjs` exit 0 (its read-back), and `ped_list_folder` — the reported type flips |
| Is the result valid? | `ped_check_errors` with `documentType: "Microflows$Nanoflow"` |
| Did anything else break? | the user's Studio Pro Errors pane |
| Does it actually work? | only after the user saves and runs — a proxy microflow cannot be exercised from the UI |

## Known unknowns

State these plainly rather than guessing:

- **What *Convert to microflow* does to a JavaScript-action or nanoflow-call activity is
  undocumented.** That is why Path C exists. If someone establishes the behaviour on a
  throwaway flow, record it here.
- **Whether a delete-then-rename reconnects callers is untested.** Page references *are*
  stored by qualified name in the unit binary (`Forms$CallNanoflowClientAction` … `Nanoflow:
  Core.NACT_Login`), so it might — but Studio Pro's delete refactor most likely nulls those
  usages first, in which case the rename restores nothing. Path A avoids the question; Path C
  assumes the pessimistic answer and re-points usages explicitly.
- **Whether the conversion preserves `errorHandlingType`** across the Abort ↔ Rollback
  boundary. Check it on the first round-trip and record the answer.
