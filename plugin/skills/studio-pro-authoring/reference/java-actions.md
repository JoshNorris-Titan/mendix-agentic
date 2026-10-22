# Java actions (and JavaScript actions)

Read this when a change needs a Java action, a Java library, or a JavaScript action. Mechanics:
for JavaScript actions read Studio Pro's `javascript-action` skill
(`read_file /skills/javascript-action/SKILL.md`). Studio Pro 11.15 ships no Java action skill,
so for Java use `ped_get_schema` and this chapter.

## What the connection can and cannot do

| Task | Over the connection? |
|---|---|
| Find a Java action | Yes: `ped_find_document` with `documentType: "JavaActions$JavaAction"` (11.15) |
| Read its definition (parameters, return type) | Yes: `ped_read_document` |
| Create or change the definition | Probably: the constructor takes only `name`; parameters, return type and toolbox info are set afterwards on the persisted shape (`actionParameters`, `actionReturnType`). Not yet tried as a write on 11.15; re-check. |
| Read or write the `.java` file | **No.** There is no Java file area (only `/jsactions` for JavaScript). Use Claude Code's own file tools on disk. |
| Add a Maven/JAR dependency | Lives in the module's `Projects$ModuleSettings` singleton (read it with the module name). Whether it can be written over the connection is unproven; re-check, or ask Josh to add it in Studio Pro. |
| Call it from a microflow | Yes: `Microflows$JavaActionCallAction` with `parameterMappings`; get its schema first. |
| Compile it | **No.** Only a run (Josh's F5, or the app run the workspace allows) compiles Java. |

## Where the files are

- `<app folder>\javasource\<module, lowercase>\actions\<ActionName>.java`. Studio Pro writes
  the stub from the definition; edit only between `// BEGIN USER CODE` and `// END USER CODE`
  (and the `EXTRA CODE` block). Anything else is overwritten.
- When the definition changes, the stub is regenerated when Studio Pro next deploys or runs.
  Until then the file on disk can disagree with the model `(seen on 11.12.2; re-check)`.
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
- No prefix for Java actions is fixed in the starter decisions yet; follow the project manual.
