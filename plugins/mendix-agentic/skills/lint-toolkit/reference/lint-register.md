# The lint register

Every lint rule a project has turned off, and every finding it has accepted on purpose, is
written down here with its reason. Without the reason, the next person turns it back on, or
"fixes" a finding that was right all along (adding rules to satisfy a "no access rules" finding
on a token entity widens access to it).

The register lives at `lint.register` in `.claude/mendix-project.json`, default
`docs/lint-register.md` in the workspace. Copy the template below to start it. Check it with:

```
node "${CLAUDE_PLUGIN_ROOT}/skills/lint-toolkit/scripts/lint-register.mjs" [--output <saved lint output>]
node "${CLAUDE_PLUGIN_ROOT}/skills/lint-toolkit/scripts/lint-register.mjs" --command   # the lint command to run: a full-catalog build, then the lint, on one line
```

It reports a `.star.off` file with no row (UNRECORDED), a row with no reason (NO REASON), a row
for a rule that is on again (STALE), and, given a saved `mxcli lint` run, each finding that is not
accepted (FINDING), a run built on a fast-mode catalog (BLIND RUN), and output with no findings
and no "0 issues" line (NO RESULT), or with no catalog line saying full mode (NO MODE). Save the
run with `2>&1` so the catalog line is in the file. A finding in a module `lint.exclude` leaves out
(default `System`) is not counted: it is reported once as EXCLUDED, meaning the run lacked
`--exclude`.

## Rules

- **Turning a rule off** is renaming its file in `.claude/lint-rules/` to `.star.off` (`mxcli
  lint` has no flag for it) **and** adding its row, in the same change.
- **Accepting a finding** is a row naming the rule and the element exactly as lint prints it after
  `at`. `Module.Prefix*` covers every element starting with that prefix; `*` covers the rule
  everywhere (prefer turning the rule off then, if it is one of the suite's Starlark rules).
  Built-in rules (MPR, SEC001–SEC003, CONV011–CONV014) can't be turned off, only accepted.
- **The reason says why it is right as it is**, not that it is known. "Working as intended:
  no role may read this from the client" is a reason; "known issue" is not.
- **A lint run is evidence only in full mode.** The catalog line must not say fast mode.

## Template

```markdown
# Lint register

## Turned-off rules

| Rule | File | Reason |
| --- | --- | --- |
| CONV010 | conv010_act_microflow_content.star.off | House rule the codebase has never followed; a convention decision, not a correctness signal. |

## Accepted findings

| Rule | Element | Reason |
| --- | --- | --- |
| SEC001 | Main.ApprovalToken | Working as intended: no access rules means no role reads it from the client. Adding rules would widen access. |
| MPR001 | Main.ENUM_* | Contradicts CONV004, which requires the ENUM_ prefix. |
```
