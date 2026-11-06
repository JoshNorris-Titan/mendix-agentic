---
id: SPB-242
title: First real use of version-control, in WebCoQuote
type: task
status: ready
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, webcoquote]
depends_on: [SPB-248]
requested_by: 
---

# SPB-242 — First real use of version-control, in WebCoQuote

## Context

From SPB-241 (2026-11-06): 1.21.0 is on every project, proven on the throwaway's proof copy. The first real commit through it is Josh's: in a WebCoQuote session, ask Claude to commit (and push), confirm the Yes/No box, and check the commit is on the server with Studio Pro's note and a message that follows WQ's wording rule. Studio Pro needs a saved sign-in for the Team Server ('Keep me signed in').

## Acceptance criteria

- [ ] Josh asks for a commit in a WebCoQuote session; Claude runs it on that message alone (no box, suite 1.23.0) and reports WebCoQuote, the branch and the message
- [ ] The commit is on the Team Server with Studio Pro's note, and its message follows WebCoQuote's wording rule
- [ ] Anything that went wrong is filed

## Notes

2026-11-06: 1.22.0 (SPB-243/244) is on WebCoQuote, so the first real use can be the whole round Josh asked for originally: "commit, pull and push" with a teammate ahead. Watch for: Studio Pro 11.x on WebCoQuote may differ from the throwaway's 11.12.6 windows.

2026-11-06 (SPB-245): suite 1.23.0 removes the Yes/No box; his message is the go-ahead. First criterion reworded to match. Needs 1.23.0 on WebCoQuote (SPB-248).
