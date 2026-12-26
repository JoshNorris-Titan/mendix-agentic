---
id: SPB-258
title: Prove and support Studio Pro 11.18
type: story
status: done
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

- [x] 11.18.0, and any 11.18 patch out by then, has a full `prove-version.mjs` run, including the hands-off ticket, and a table row that matches it.
- [x] Every command and handler 11.18's connection offers is sorted into read or write in `lib/lisp.mjs` and the handler guard, so none skips the restore point or the error check.
- [x] Every failure is fixed, or is a named limit with what to do instead (`clash/combine`, which failed in 1 of 3 runs on 11.18.0, is SPB-312).
- [x] Proven on an 11.18 copy of one real project too, never its real checkout.
- [x] The authoring guide has what differs from 11.17. Released.

## Notes

- **Nanoflows and rules can now be made over the connection.** Prove it. If it holds, 11.18 uses it instead of the convert route.
- **Version control windows changed:** the Branches pane replaces Branch Line Manager and the History dialog is gone. Check `sp-merge.ps1` and `sp-commit.ps1`.
- Path limits: 177 characters for a versioned app's folder, 210 for the `.mpr`.
- `mx check` rejects bad option combinations and drops `-p` later. Check `mx-check.mjs`.
- Studio Pro's terminal connects Claude Code to the open app by itself. Check it doesn't clash with the suite's own connection.
- **Warning for projects:** client certificate sign-in is broken in 11.17.0, 11.17.1 and 11.18.0, and Mendix says not to upgrade apps that use it. Put this in the version's row.
- From the files (`planning/reviews/spb-253-prep/findings.md`): nanoflow, rule and authentication are new writable types. A read's shapes are called `stored-element-shapes`, where 11.17 said `element-shapes`: check `lib/lisp.mjs` and `lib/mcp.mjs` first. The guide no longer mentions `rename`. `mx module-import`'s exit codes changed meaning.

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. 11.18.0 is the only 11.18 in Mendix's list. 11.18.0.md (56 pass; one fail, the proof's own outdated check) and 11.18.0-screen.md (25 pass, that check too) cover all 78, none differing from the row. 11.18.0-hands-off.md: pass. planning/reviews/version-runs/
  2. reads/jobs in 11.18.0.json: all 28 handlers sorted as read, run, vc, module or model. lib/lisp.mjs lists 5 read and 4 write commands; anything unknown counts as a write (lib/handlers.mjs, lisp.test.mjs). planning/reviews/version-runs/11.18.0.json
  3. The convert fail and the hint fail are fixed; the Crash Report box is a written limit. But on release code clash/combine failed in 1 of 3 runs: committed, the rebase never began. planning/reviews/release-3.6.0-evidence/11.18.0-session-sharing-clash.md **Not shown:** clash/combine's fail now and then on 11.18.0 is neither fixed nor named as a limit with what to do in tested-limits.md.
  4. Copy of Talon Scheduler, 11.15.0 to 11.18.0: 0 new errors, changed, converted, committed and pushed to a local remote, run, 56 of 56 unit tests. The real checkout's fingerprints are the same before and after. planning/reviews/spb-258-evidence/real-project/
  5. reference/studio-pro-11.18.md says what differs from 11.17 (scripts, nanoflows and rules, pages, jobs, commit). Tags mendix-agentic--v3.6.0 and remote branch release both at a6cee84f (git ls-remote).
- What the work showed to be wrong above:
  - Notes: 'nanoflow, rule and authentication are new writable types'. Authentication isn't: 11.18.0 answers 'is not a document type' (tested-limits.md, studio-pro-11.18.md).
  - Notes: 'Mendix says not to upgrade apps that use [client certificates]'. Mendix's public 11.17 and 11.18 release notes didn't list it on 2026-12-23 (lib/studio-pro-versions.mjs); unconfirmed, SPB-310.
