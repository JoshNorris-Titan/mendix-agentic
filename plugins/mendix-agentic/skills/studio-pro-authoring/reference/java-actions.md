# Java actions (and JavaScript actions)

Read this when a change needs a Java action, a Java library, or a JavaScript action. Mechanics:
for JavaScript actions read Studio Pro's `javascript-action` skill
(`read_file /skills/javascript-action/SKILL.md`). Studio Pro 11.15 ships no Java action skill,
so for Java use `ped_get_schema` and this chapter.

## What the connection can and cannot do

**On 11.17 and 11.18 the table below doesn't apply:** Claude creates and changes the definition itself, starts the app once and stops it
(which makes the `.java`), writes the user code with `write_file`, and compiles with `compile_java` (a failed compile answers `isError: false`; read the text).
See `studio-pro-11.17.md`, *Java actions*. The table is for a connection with the `ped_*` tools, up to 11.16.1.
**11.16 is in between:** Claude makes a new definition itself and compiles; the table says where.
The whole run (definition, code, compile, call) was made on 11.16.0, 11.16.1, 11.17.0, 11.17.1 and 11.18.0 (SPB-308, SPB-316).

| Task | Over the connection? |
|---|---|
| Find a Java action | Yes: `ped_find_document` with `documentType: "JavaActions$JavaAction"` (11.15) |
| Read its definition (parameters, return type) | Yes: `ped_read_document` |
| Create the definition | **11.16.0 and 11.16.1: yes**, `ped_create_document` (its schema first); return type and type parameters go in the create, parameters in an update after it (SPB-308; `tested-limits.md`, *The starter's Java steps*). Read it back. **11.12.2 to 11.15.0: no** ("Document type 'JavaActions$JavaAction' cannot be created"): it is Josh's (below). |
| Change the definition | **No** up to 11.15.0 ("Document type JavaActions$JavaAction is read-only", seen on 11.15.0). **11.16.0 and 11.16.1: yes for adding a parameter**, `add` on `/actionParameters`; other changes weren't tried. |
| Read or write the `.java` file | **No.** There is no Java file area (only `/jsactions` for JavaScript). Use Claude Code's own file tools on disk. |
| Add a Maven/JAR dependency | Lives in the module's `Projects$ModuleSettings` singleton (read it with the module name). Whether it can be written over the connection is unproven; re-check, or ask Josh to add it in Studio Pro. |
| Call it from a microflow | Yes: `Microflows$JavaActionCallAction` with `parameterMappings`; get its schema first. |
| Compile it | **11.16.0 and 11.16.1: yes**, `compile_java` (read its text: a failed compile answers `isError: false`), once the app has been built and while it isn't running. **11.12.2 to 11.15.0: no.** Only a run compiles Java: Claude's own `mendix_app` run where the workspace allows it (`scripts/app-run.mjs`), or Josh's F5. |

## Who does what

1. **Josh defines the action in Studio Pro** (on 11.16 Claude makes it, and steps 2 to 4 are the same, with
   `compile_java` for the last compile). During setup that is Sitting A, only where the connection has no `compile_java`
   (the mendix-starter plugin's `new-mendix-project/reference/manual-steps.md`, for a new app); later, a `# Next Steps` item with the exact
   definition: module and folder, name, parameters (name and type, type parameters included),
   return type. Claude writes that definition out in full; Josh only copies it.
2. **Claude checks it** with `ped_read_document` against the definition it asked for.
3. **A build generates the stub.** Claude runs the app (or waits for Josh's F5). Until then
   `javasource/<module>/actions/<ActionName>.java` does not exist or is out of date.
4. **Claude writes the user code** between `// BEGIN USER CODE` and `// END USER CODE` (plus the
   `EXTRA CODE` block and any `<module>.impl` classes) with its own file tools, then runs the app
   again to compile it.

A flow that calls the action needs the definition to exist. If it does not yet, build the rest of
the flow, park the call, and add it once step 2 passes; never invent a stand-in action. A changed
definition goes back to step 1.

## Where the files are

- `<app folder>\javasource\<module, lowercase>\actions\<ActionName>.java`. Studio Pro writes
  the stub from the definition; edit only between `// BEGIN USER CODE` and `// END USER CODE`
  (and the `EXTRA CODE` block). Anything else is overwritten.
- When the definition changes, the stub is regenerated when Studio Pro next deploys or runs.
  Until then the file on disk can disagree with the model `(seen on 11.12.2; re-check)`.
- **The first start of the app each time Studio Pro is opened rewrites the action files that are out of date in the
  checkout**, nothing asked, on the same version too, until the rewritten ones are committed: the text around the hand-written code
  only (`tested-limits.md`, *Action files a start rewrites*). Don't put them back while that Studio Pro is open. Before that start `compile_java`
  can fail over those files alone (`cannot find symbol` in a module nobody touched): start the app once, then compile.
- JavaScript actions: `/jsactions/<module, lowercase>/actions/<ActionName>.js`, readable and
  writable with the connection's `read_file` / `write_file`.
- JARs land in `vendorlib` after Studio Pro syncs dependencies. Pin a library to the version the
  Mendix runtime already bundles where one exists (Jackson is the usual clash).

## Starter rules

- Keep the action thin: read parameters, call a class in `<module>.impl`, return. The real code
  lives in those classes, outside the generated area.
- Every call to a Java action gets the custom error handler from `expressions-and-errors.md`:
  `Custom` or `CustomWithoutRollBack`, log with stack trace, then end. Never `Continue`.
- Inside the Java, catch, log with the module's logger, and rethrow; do not return a quiet
  `null` on failure.
- Bulk work in Java follows the batching rules in `validation-and-patterns.md`: page the query,
  commit each batch as one list.
- Logic that a unit test should cover stays in a microflow where it can. Unit tests call flows,
  and a Java action is only testable through the flow that calls it.
- No prefix for Java actions is fixed in the starter decisions yet; follow the project's own rules.
