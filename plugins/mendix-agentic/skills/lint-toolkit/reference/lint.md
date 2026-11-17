# Lint Project

> **Reads the `.mpr` on disk — the LAST SAVED state.** On a Studio Pro version whose writes don't
> save themselves (`studioProVersion`; tested limits, "Does a write save itself?"), connection
> edits are invisible here until Studio Pro saves. Save first yourself (never ask Josh):
> `powershell -NoProfile -File "${CLAUDE_PLUGIN_ROOT}/skills/autonomous/scripts/save-app.ps1" -Mpr <checkout .mpr>`. For live validation use `mcp__mendix__ped_check_errors`
> (`validate-project.md`).

Check a Mendix project for common issues like naming convention violations, security gaps, and best practice deviations.

## Commands

Every run leaves out the modules in `lint.exclude` (default `System`: Mendix's own, which the
project can't change and which would otherwise add dozens of findings). The project's command,
app file and `--exclude` flags filled in from its settings:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/lint-toolkit/scripts/lint-register.mjs" --command
# mxcli search "anything" -q --format names -p "<app>.mpr"; mxcli lint -p "<app>.mpr" --exclude System
```

The printed line builds a full catalog first (the search needs one), so the lint loads it from the
cache and its catalog line says full mode. Run it as printed; a lint run alone on a stale or missing
catalog builds a fast one, which the register check rejects as `BLIND RUN` (below).

The register check doesn't count a finding in an excluded module (it reports it as `EXCLUDED`).
The other forms below take the same `--exclude` flags.

```bash
# Basic lint
mxcli lint -p app.mpr --exclude System

# With colored output
mxcli lint -p app.mpr --color

# JSON output
mxcli lint -p app.mpr --format json

# SARIF output (for CI/GitHub)
mxcli lint -p app.mpr --format sarif > "<scratchpad>/results.sarif"   # never beside the app: the guard refuses writes into the checkout

# List available rules
mxcli lint -p app.mpr --list-rules

# Exclude more modules (a project lists them in lint.exclude)
mxcli lint -p app.mpr --exclude System --exclude Administration
```

## MPR001 contradicts CONV004

The built-in MPR001 (PascalCase naming) flags every enumeration named with the `ENUM_` prefix,
which the suite's CONV004 *requires*. A project that follows CONV004 accepts MPR001 on its
enumerations in its register (`MPR001 | <Module>.ENUM_* | Contradicts CONV004, which requires the
prefix.`); renaming to satisfy MPR001 breaks CONV004 and every expression using the
enumeration. Built-in rules can't be turned off, only accepted.

## Built-in Go Rules

| Rule | Category | Description |
|------|----------|-------------|
| MPR001 | naming | NamingConvention - PascalCase with 21 microflow prefixes (ACT_, SUB_, DS_, VAL_, SCH_, IVK_, BCO_, ACO_, etc.) |
| MPR002 | quality | EmptyMicroflow - Microflows should have at least one activity |
| MPR003 | design | DomainModelSize - Max persistent entities per domain model |
| MPR004 | quality | ValidationFeedback - Validation feedback with empty message |
| MPR005 | quality | ImageSource - IMAGE widgets with no source configured |
| MPR006 | quality | EmptyContainer - Empty layout containers |
| MPR007 | security | PageNavigationSecurity - Navigation pages need allowed roles (CE0557) |
| SEC001 | security | NoEntityAccessRules - Persistent entities need access rules |
| SEC002 | security | WeakPasswordPolicy - Password minimum length should be 8+ |
| SEC003 | security | DemoUsersActive - Demo users should be off at Production security |
| CONV011 | performance | NoCommitInLoop - Commit actions inside loops cause N+1 issues |
| CONV012 | quality | ExclusiveSplitCaption - Exclusive splits need meaningful captions |
| CONV013 | quality | ErrorHandlingOnCalls - External calls (REST/WS/Java) need custom error handling |
| CONV014 | quality | NoContinueErrorHandling - Don't silently swallow errors with Continue |

## Bundled Starlark Rules

These are loaded automatically from `.claude/lint-rules/`:

| Rule | Category | Description |
|------|----------|-------------|
| SEC004 | security | GuestAccessEnabled - Review anonymous user entity access |
| SEC005 | security | StrictModeDisabled - XPath constraint enforcement off |
| SEC006 | security | PIIAttributesExposed - PII-sounding attributes need access rules |
| SEC007 | security | UnconstrainedAnonymousEntityRead - DIVD-2022-00019 detection |
| SEC008 | security | PIIUnconstrainedRead - PII entities readable without row scoping |
| SEC009 | security | MissingMemberRestriction - Large entities without attribute-level access |
| ARCH001 | architecture | CrossModuleDataAccess - Pages should use same-module entities |
| ARCH002 | architecture | DataChangesThroughMicroflows - Enforce microflow-based writes |
| ARCH003 | architecture | EntityBusinessKey - Persistent entities need a unique key |
| QUAL001 | quality | McCabeComplexity - Microflow cyclomatic complexity threshold |
| QUAL002 | quality | MissingDocumentation - Entities/microflows need documentation |
| QUAL003 | quality | LongMicroflows - Microflows with >25 activities |
| QUAL004 | quality | OrphanedElements - Unreferenced elements in the project |
| DESIGN001 | design | EntityAttributeCount - Entities with too many attributes |
| CONV001 | naming | BooleanNaming - Boolean attributes start with Is/Has/Can/Should/Was/Will |
| CONV002 | naming | NoEntityDefaultValues - Avoid attribute defaults, use microflows |
| CONV003 | naming | PageNamingSuffix - Pages end with _NewEdit/_View/_Overview/etc. |
| CONV004 | naming | EnumerationPrefix - Enumerations start with ENUM_ |
| CONV005 | naming | SnippetPrefix - Snippets start with SNIPPET_ |
| CONV006 | security | NoCreateDeleteRights - Use microflows for create/delete |
| CONV007 | security | XPathOnAllAccess - Entity access should have XPath constraints |
| CONV008 | security | ModuleRoleMapping - Each module role maps to one user role |
| CONV009 | quality | MaxMicroflowObjects - Microflows should have <= 15 activities |
| CONV010 | architecture | ACTMicroflowContent - ACT_ microflows should only have UI actions (a house style: a project that never split ACT_ from SUB_ turns it off, with a register row) |
| CONV015 | quality | NoEntityValidationRules - Use VAL_ microflows instead |
| CONV016 | performance | NoEventHandlers - Use explicit microflow calls instead |
| CONV017 | performance | NoCalculatedAttributes - Use stored attributes updated by microflows |

## Best Practices Report

Generate a scored report with category breakdown:

```bash
# Markdown report (default)
mxcli report -p app.mpr

# HTML report
mxcli report -p app.mpr --format html --output report.html

# JSON report
mxcli report -p app.mpr --format json
```

The report scores the project across 6 categories: Security, Quality, Architecture, Performance, Naming, Design (0-100 each).

## Custom Starlark Rules

Place `.star` files in `.claude/lint-rules/` to add project-specific rules. They run alongside built-in rules. See the skill file `write-lint-rules.md` for the full API reference.

## Output Formats

- **text** (default) - Human-readable, grouped by module
- **json** - Machine-readable JSON
- **sarif** - SARIF 2.1.0 for GitHub Actions and IDE integration

## Example Output

```
Sales
-----
  ⚠ Entity name 'customer_info' should use PascalCase [MPR001]
      at Sales.customer_info
      → CustomerInfo

  ⚠ Microflow 'test' has no activities [MPR002]
      at Sales.test
      → Add activities or remove unused microflow

2 issues: 0 errors, 2 warnings, 0 info
```

## Is the run clean, or blind?

A catalog built in **fast mode** leaves access rules out, so every access-rule rule (SEC007,
SEC008, CONV006, CONV007) reports zero findings and the run looks clean. `mxcli lint` builds the
catalog itself and **picks fast mode when the cache is stale**. Check the catalog line near the
top of the output:

```
Loading cached catalog (built 10s ago, full mode)...   <- trustworthy
Building catalog (fast mode)...                        <- access-rule findings are missing
```

On fast mode, rebuild in full mode (`refresh-catalog.md`, which also covers the guard refusing
`mxcli exec`) and lint again. Run `lint-register.mjs --output <saved output>` (see
`lint-register.md`): it flags a fast-mode run, output with no result line, and every finding the
register doesn't accept.

## Tips

- The linter builds the catalog if needed, in fast mode when the cache is stale (above)
- `--exclude` comes from `lint.exclude`; `--command` prints it, after the full-catalog build
- SARIF output integrates with GitHub code scanning
- Exit code is 1 if any errors are found (not warnings)
- Use `mxcli report` for a comprehensive scored assessment
