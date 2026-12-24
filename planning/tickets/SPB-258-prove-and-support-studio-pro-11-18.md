---
id: SPB-258
title: Prove and support Studio Pro 11.18
type: story
status: in-progress
priority: P2
epic: SPB-253
estimate: L
assignee: josh
labels: [versions]
depends_on: [SPB-256]
requested_by: 
---

# SPB-258 — Prove and support Studio Pro 11.18

## Context

The newest release on 2026-12-22, and long-term support, so it is where projects will go next. It also changed the most.

## Acceptance criteria

- [ ] 11.18.0, and any 11.18 patch out by then, has a full `prove-version.mjs` run, including the hands-off ticket, and a table row that matches it.
- [ ] Every command and handler 11.18's connection offers is sorted into read or write in `lib/lisp.mjs` and the handler guard, so none skips the restore point or the error check.
- [ ] Every failure is fixed, or is a named limit with what to do instead.
- [ ] Proven on an 11.18 copy of one real project too, never its real checkout.
- [ ] The authoring guide has what differs from 11.17. Released.

## Notes

- **Nanoflows and rules can now be made over the connection.** Prove it. If it holds, 11.18 uses it instead of the convert route.
- **Version control windows changed:** the Branches pane replaces Branch Line Manager and the History dialog is gone. Check `sp-merge.ps1` and `sp-commit.ps1`.
- Path limits: 177 characters for a versioned app's folder, 210 for the `.mpr`.
- `mx check` rejects bad option combinations and drops `-p` later. Check `mx-check.mjs`.
- Studio Pro's terminal connects Claude Code to the open app by itself. Check it doesn't clash with the suite's own connection.
- **Warning for projects:** client certificate sign-in is broken in 11.17.0, 11.17.1 and 11.18.0, and Mendix says not to upgrade apps that use it. Put this in the version's row.
- From the files (`planning/reviews/spb-253-prep/findings.md`): nanoflow, rule and authentication are new writable types. A read's shapes are called `stored-element-shapes`, where 11.17 said `element-shapes`: check `lib/lisp.mjs` and `lib/mcp.mjs` first. The guide no longer mentions `rename`. `mx module-import`'s exit codes changed meaning.
