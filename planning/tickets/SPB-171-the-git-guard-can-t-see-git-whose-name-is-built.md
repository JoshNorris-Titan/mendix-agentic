---
id: SPB-171
title: "The git guard can't see git whose name is built while the command runs"
type: spike
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: [SPB-147]
requested_by: 
---

# SPB-171 — The git guard can't see git whose name is built while the command runs

## Context

Found by SPB-147's fresh-context review (2026-11-05). The git guard reads the command text, so it can't see git when the command builds the program's name as it runs: ${x:-g}it, $(printf gi)t, x=gi; ${x}t, a glob like /mingw64/bin/g?t.exe, PowerShell & ('gi'+'t') or &('{0}it' -f 'g'). These allow a commit in the Mendix checkout. Reading text can't close this class. Options to weigh: refuse any command whose program name isn't a plain word (cost: $PYTHON-style commands); or a second line of defence in the checkout itself, such as a git pre-commit / reference-transaction hook that refuses when CLAUDECODE is set (cost: it lives in each checkout's .git, and Studio Pro's own commits must still pass). Decide which, if any.

## Acceptance criteria

- [ ] 

## Notes

SPB-147 round 2 (2026-11-05): most shapes in Context are now caught (expansions dropped out of the name, PowerShell + joins, globs that match git, aliases, a program named by a variable alongside git). Still open: a name built in a way that leaves no trace of "git" in the text, such as PowerShell `&("{0}it" -f 'g')`. The second-line-of-defence question stands.

From SPB-147's last rounds (2026-11-05): the same class includes a program that runs git internally from a file the guard doesn't read as a script (cscript x.vbs), and a file written now that git later runs because the user's config wires it in (a textconv or diff program on PATH, e.g. ~/bin/astextplain). Reading the command text can't see either.
