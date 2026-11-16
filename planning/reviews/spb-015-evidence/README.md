# SPB-015 evidence

Authoritative runs (final script version, read by `tested-limits.md`):

- `11.12.6-throwaway.json` / `.log`: port 7796, `--module MyFirstModule --entity ZZ_AccessItem2 --roles MyFirstModule.User`
- `11.12.2-tt-proof.json` / `.log`: port 7782, `--module Main --entity ZZ_AccessItem --roles Main.Consultant,Main.ProjectManager`
- `11.15.0-ameristar-proof.json` / `.log`: port 7790, own `ZZ_AccessRules` module and roles

Superseded (kept for the record only; don't read results from them):

- `11.12.2-tt-proof-run1-blocked.*`: stopped at setup (the read-result shape wasn't parsed yet).
- `11.12.2-tt-proof-run2-crossmodule-roles.*`: older script that counted "Applying operations failed" replies
  as accepted, so refused calls show as accepted/no-effect; also used another module's roles, which the error
  check rejects ("Please re-select module roles"). Its only use is that cross-module finding.
- `11.12.6-throwaway-run1-no-module-roles.*`: blocked, module roles can't be created on 11.12.6.
- `11.12.6-throwaway-run2-role-missing.*`, `-run3-main-has-no-roles.*`: guessed roles that don't exist; setup failed.
- `11.15.0-ameristar-proof-run1-backend400.*`, `-run2-oops-dialog.*`: Studio Pro was stuck on an "Oops"
  dialog (copy with no git remote); every call returned 400. Fixed with a local bare remote.

The authoritative runs predate the `works-but-errors` / `read-error` outcomes. Each of their `works`
attempts has `errorCheck: "No errors found."`, and every rule's member list read back non-empty.
