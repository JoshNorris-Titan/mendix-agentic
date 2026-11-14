---
id: SPB-251
title: guard-git refuses any node script holding an unclosed bracket word with a g in it
type: bug
status: cancelled
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, git]
depends_on: []
requested_by: 
---

# SPB-251 — guard-git refuses any node script holding an unclosed bracket word with a g in it

## Context

Found in SPB-250 (2026-11-07). guard-git reads a script before node runs it, and line 588 refuses it when involvesGit(text) is true and the script uses child_process. involvesGit splits the text into words and calls globIsGit on each; globIsGit builds a RegExp from a word with * ? [ in it, and a word like '[ping,' (from code such as execFile(x, [ping, String(port)])) or 'argv[i' is an invalid RegExp, so the catch returns true: the script counts as running git. So 'node open-on-start.mjs --launch' was refused with 'git invoked through node cannot be analysed'. SPB-250 worked around it by writing Array.of(...) and .at() in that file. Any other suite script with common JavaScript like this is refused the same way when a session runs it with node.

## Acceptance criteria

- [ ] A node script whose code holds words like `[ping,` or `argv[i` and uses child_process, but never names git, is not refused by guard-git.
- [ ] A script that really runs git through a glob (`g?t`, `[g]it`, `*it.exe`) is still refused; guard-git's existing tests stay green.
- [ ] A test covers both.
- [ ] SPB-250's workaround comment in hooks/open-on-start.mjs is kept or removed to match.

## Notes
- 2026-11-13: cancelled. guard-git was removed in SPB-283 (suite 2.1.0), so this no longer applies.
