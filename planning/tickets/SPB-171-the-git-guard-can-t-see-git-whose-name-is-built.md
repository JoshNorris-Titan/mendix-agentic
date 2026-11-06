---
id: SPB-171
title: "The git guard can't see git whose name is built while the command runs"
type: spike
status: done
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

- [x] A decision is recorded: a second line of defence in the Mendix checkout (a git hook that refuses inside a Claude session), refusing non-plain program names, both, or neither, with what each costs
- [x] The chosen change has its own ticket, or the residual risk is written into the suite's docs as a known limit

## Notes

SPB-147 round 2 (2026-11-05): most shapes in Context are now caught (expansions dropped out of the name, PowerShell + joins, globs that match git, aliases, a program named by a variable alongside git). Still open: a name built in a way that leaves no trace of "git" in the text, such as PowerShell `&("{0}it" -f 'g')`. The second-line-of-defence question stands.

From SPB-147's last rounds (2026-11-05): the same class includes a program that runs git internally from a file the guard doesn't read as a script (cscript x.vbs), and a file written now that git later runs because the user's config wires it in (a textconv or diff program on PATH, e.g. ~/bin/astextplain). Reading the command text can't see either.

**Options (2026-11-05).**

1. **Refuse any command whose program name isn't a plain word.** Costs: breaks `$PYTHON`, `"$NODE"` and `& $exe` styles the suite's own skills and Josh's projects use; still misses `cscript x.vbs` and programs git runs from the user's config. Closes part of the class, not the class.
2. **A second line of defence in the checkout**: hooks in the Mendix checkout's `.git/hooks` (`reference-transaction`, plus `pre-commit` and `pre-push`) that refuse when `CLAUDECODE` is set. Catches every way a Claude session reaches git, however the name was built, and `reference-transaction` isn't skipped by `--no-verify`. Costs: installed per checkout and checked by the suite (hooks aren't versioned, so nothing reaches the team); Studio Pro's own commits must still pass, and Studio Pro launched by the suite today inherits the session's environment (`Start-Process` in `launch-core.ps1`), so the launch must drop `CLAUDECODE`; whether Studio Pro's git runs hooks at all must be proven first. Still open: a command that turns hooks off on purpose (`-c core.hooksPath=`), which is deliberate evasion, not an accident.
3. **Neither**: write the residual risk into the suite's docs as a known limit. Costs nothing; leaves prompt-injected or careless built names able to commit in the checkout.

**Decision (recommended, pre-approved by Josh for this pass): option 2**, the checkout hook, with the text guard kept as the first line. It closes the class the text guard can't, at a cost only the suite pays, and option 1's breakage buys too little. Implementation: SPB-186 (proves Studio Pro's behaviour first, then ships).

Approval (2026-11-05): Josh, in the orchestrating session, pre-approved the recommended answer on every open decision in this backlog pass and asked that tickets close without a final approval stop.
