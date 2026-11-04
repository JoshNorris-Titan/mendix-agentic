# WebCoQuote lint configuration

How to run it, what's been turned off, and which findings are known-accepted.

## Run it like this

```bash
mxcli lint -p "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr" --exclude System
```

`--exclude System` drops 78 findings against the Mendix System module, which we don't own and
can't change (27 of them are SEC001 on `System.Session`, `System.User`, the workflow tables,
etc.). Everything below assumes that flag.

## ⚠️ The catalog mode trap — read before trusting a lint run

`mxcli lint` builds its catalog automatically, and **it picks fast mode when the cache is
stale**. A fast-mode catalog does not populate access rules, so every access-rule rule —
SEC007, SEC008, CONV006, CONV007 — silently reports **zero findings**. The run looks clean and
exits 0. This is a false pass, not a fix.

Always check the second line of output:

```
Loading cached catalog (built 10s ago, full mode)...   <- trustworthy
Building catalog (fast mode)...                        <- access-rule findings are MISSING
```

If it says fast mode, force a full rebuild with any command that requires one, then re-lint:

```bash
mxcli search "anything" -q --format names >/dev/null   # forces a FULL catalog build
mxcli lint -p "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr" --exclude System
```

(`REFRESH CATALOG FULL` is the documented way, but it runs through `mxcli exec`, which the
guard hook blocks in this repo.)

## Disabled rules

Starlark rules load from `*.star` in this directory, so a rule is disabled by renaming it to
`*.star.off`. Each disabled file carries its own rationale header. `mxcli lint` has **no
rule-disable flag** — renaming is the only lever.

| Rule | File | Findings | Why off |
|------|------|---------:|---------|
| CONV010 | `conv010_act_microflow_content.star.off` | 398 | House rule ("ACT_ contains only UI actions") the codebase has never followed. 27% of all findings. A convention decision, not a correctness signal. |
| QUAL004 | `orphaned_elements.star.off` | 140 | Can't see page→page or page→datasource edges, so it calls live `DS_*` microflows and reachable pages "orphaned". Nearly all false. |

Re-enable either by renaming back to `.star`.

## Known-accepted findings (cannot be disabled)

MPR001, MPR00x, SEC001, SEC002 and SEC003 are **built-in Go rules compiled into mxcli**. There
is no config or flag to suppress them, so these stay in the output permanently and must be
recognised by eye:

- **SEC001 — `Main.ApprovalToken`, `Core.SessionResetPassword` (2 findings).** *Working as
  intended — do not "fix".* Having no access rules means no role can read these from the
  client, which is the point: `ApprovalToken` gates the anonymous customer-approval flow, which
  is why `Main.DS_Project_ByToken` runs with entity access off. Adding rules to satisfy the
  linter would widen access on the token entity.
- **MPR001 — 10 enumerations (`ENUM_*`).** Directly contradicts CONV004, which *requires* the
  `ENUM_` prefix. The project follows CONV004 (10 of 11 enums have the prefix), so MPR001 is the
  wrong rule here. Renaming to satisfy it would break CONV004 and every expression referencing
  the enums. Ignore MPR001 on enumerations.
- **SEC004 — guest access enabled (1 finding).** *Deliberately left ON.* Guest access is
  load-bearing for the customer token-link approval flow, so it will never be "fixed" — but it
  is a one-line standing reminder to re-check anonymous grants, which is exactly the review
  that caught the SEC007 batch. Cheap to keep, useful to see.

## Open items

- **SEC008 / SEC006 — PII member rights.** `Main.Project.ContactEmail` and
  `Main.ExpenseReportDocuments.Contents` are still readable by `Main.Anonymous`. Now row-scoped
  (see below) so the blast radius is one in-flight approval rather than the whole table, but
  the attributes should still be set to None. **Must be done by hand in Studio Pro** — the MCP
  server can never reduce an existing member right.
- **SEC003 — demo users enabled at Production security level.** Not yet investigated.
- **SEC005 — strict mode disabled.** Enabling it changes XPath enforcement app-wide and
  interacts directly with the Anonymous row constraints; needs its own pass with a full
  regression run, not a drive-by flip.

## History

- **2026-08-06** — SEC007 (10 errors, anonymous unconstrained read, DIVD-2022-00019) fixed by
  adding row constraints anchored on `ENUM_AssignmentEntryStatus.AwaitingCustomerApproval` to
  all 10 `Main.Anonymous` access rules. Verified: SEC007 10 → 0, and `Main.Anonymous` dropped
  out of the SEC008 role lists for `Customer` and `Project`.
