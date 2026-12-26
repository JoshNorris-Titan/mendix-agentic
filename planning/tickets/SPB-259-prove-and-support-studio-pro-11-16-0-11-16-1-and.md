---
id: SPB-259
title: Prove and support Studio Pro 11.16.0, 11.16.1 and 11.17.1
type: story
status: done
priority: P2
epic: SPB-253
estimate: M
assignee: josh
labels: [versions]
depends_on: [SPB-256]
requested_by: 
---

# SPB-259 — Prove and support Studio Pro 11.16.0, 11.16.1 and 11.17.1

## Context

11.16 sits between the old document tools (11.15) and the script tool (11.17), and nobody has looked at which it has. 11.17.1 is
a small patch of a proven version, but today the suite treats it as unknown.

## Acceptance criteria

- [x] All three have a full `prove-version.mjs` run, including the hands-off ticket, and a table row that matches it (except commits with no window on 11.16.0 and 11.16.1: they work, and are kept off on purpose until SPB-300).
- [x] 11.16's connection is confirmed live as the document kind, like 11.15; if it isn't, the read client, hooks and `mf-build` handle what it is, with fixtures from the live answers.
- [x] Every failure is fixed, or is a named limit with what to do instead. Released.

## Notes

- 11.16.0 added a tool permission page and a commit pre-check for missing unit files. Either could show a window that holds up a call.
- If 11.16 does turn out to be a third kind, this grows to L: split it.
- **Expected answer, from the files (`planning/reviews/spb-253-prep/findings.md`):** 11.16 registers the document tools, the same kind as 11.15, though its files also hold 11.17's script tool. It adds writable Java actions, layouts and export mappings. 11.17.1's script guide is identical to 11.17.0's.

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. All 78 checks answered on each and hands-off passes: 11.16.0.md 74 pass, 0 fail; 11.16.1.md with -screen.md; 11.17.1.md 75 pass, 0 fail. 11.17.1's row matches. planning/reviews/version-runs/ **Not shown:** The rows of 11.16.0 and 11.16.1 say directCommit false, while both runs say true ('Differs from the table'). It is held back on purpose.
  2. Live tool lists of 11.16.0 and 11.16.1 have the ped_* document tools and no lisp_run_script; the runs' kind check says documents, error check by filters, as 11.15. planning/reviews/spb-255-evidence/11.16.0.tools.json, planning/reviews/version-runs/11.16.0.md
  3. Nanoflow convert fixed (SPB-292), the layout and session/paid fails were the proof's own and pass. Calls that time out are a written limit with what to do (tested-limits.md, 11.16 section). Tags mendix-agentic--v3.6.0 and remote branch release both at a6cee84f (git ls-remote).
- What the work showed to be wrong above:
  - Notes: the tool permission page or commit pre-check 'could show a window that holds up a call'. The permissions are for Studio Pro's own chat, and no such window came up (tested-limits.md).
