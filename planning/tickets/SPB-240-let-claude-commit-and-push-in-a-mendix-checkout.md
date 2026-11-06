---
id: SPB-240
title: Let Claude commit and push in a Mendix checkout when Josh explicitly says to
type: story
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, git, webcoquote]
depends_on: []
requested_by: 
---

# SPB-240 — Let Claude commit and push in a Mendix checkout when Josh explicitly says to

## Context

Josh, 2026-11-06 - on projects like WebCoQuote he wants to be able to tell Claude to commit, push and similar, and have it do so. Today the suite's git guard refuses every git change in a Mendix checkout outright (hooks/guard-git.mjs, 'allows read-only git only'), core.md says never commit or push in the checkout, and the WebCoQuote memory says nothing outward-facing happens there without Josh. So even an explicit instruction is refused.

## Acceptance criteria

- [x] Claude can commit (Studio Pro's own Commit and Push), push, pull, switch branch and create a branch in a Mendix checkout, through one suite command (`version-control`, `vc.mjs`), on every project with no setting
- [x] A commit made this way carries Studio Pro's metadata note and is on the server afterwards
- [x] A step runs only when Josh's latest message asks for it (guard-vc), and only after he says Yes in vc.mjs's own Yes/No box (No by default, no answer is No), whatever the permission mode
- [x] A command the guard didn't recognise gets no pass and does nothing; Studio Pro's scripts can't be run around it from a command
- [x] Raw git in the checkout stays read-only and destructive git stays refused; the git guard lets only the suite's own vc.mjs through
- [x] A commit message with the project's `outward.forbid` words, a commit with an agent file among the changes, and a commit or pull that would need combining with newer server work are refused
- [x] Proven on a proof copy of the throwaway app: commit, push, pull, new branch, switch, the Yes/No box, and each refusal
- [x] Suite release 1.21.0: version, CHANGELOG, README, core.md, the plugin's tests pass (392/392)
- [x] WebCoQuote's CLAUDE.md and the saved WebCoQuote memory say Claude commits/pushes when Josh asks
- [x] Fresh-context reviews run (four) and their findings dealt with
- [x] Josh approves the evidence page (`planning/reviews/spb-240-evidence.html`)

## Notes

**Paused 2026-11-06 at Josh's request.** Built and proven on the proof copy (`C:\Users\Josh\Mendix\spb-240-proof`,
branches `spb-240-proof` / `spb-240-proof-b` on the throwaway's remote): the `version-control` skill (`vc.mjs`), the
`guard-vc` hook, the git guard letting the suite's own `vc.mjs` through, `sp-merge.ps1` push / `-Mpr` / no-id fallbacks,
suite 1.21.0 (version, CHANGELOG, README, core.md). WebCoQuote's CLAUDE.md and the saved memory are updated.
Gate 1 answers: every project with no switch; commit through Studio Pro's own Commit and Push; Josh says it in chat
and confirms a prompt; covers commit, push, pull and branches. Branches use git with Studio Pro closed, because Studio
Pro's branch manager asked for a sign-in and crashed on the proof copy.
First fresh review found 8 issues; all dealt with: the git guard blocked vc.mjs; sp-merge.ps1 could be run around the
guard; loose keyword matching; non-human transcript entries; branch publish failure; the pull window check; renamed
paths and leading-dash messages. Also: a commit while the server is ahead is now refused (pull first). Plugin tests:
386 pass, 0 fail. Evidence in `planning/reviews/spb-240-evidence/`.
**Left:** acceptance criteria not yet ticked in this file; a second fresh review of the fixes; the evidence page for
Josh; rolling 1.21.0 out to the projects (WebCoQuote is on 1.20.0, so it can't use this yet); the proof copy's Studio
Pro is still open and can be closed.

**Resumed 2026-11-06.** Second, third and fourth fresh reviews run; findings and fixes are on the evidence page. The
confirmation moved from Claude Code's permission prompt (which auto mode may settle) into vc.mjs's own Windows Yes/No
box. Not closed, by design and said in the code: another program pressing the box's Yes, or a script file driving
sp-merge.ps1 itself (possible before this change too); both need a session deliberately getting round the suite.
Rollout of 1.21.0 to the projects is not done yet.

**Approved by Josh, 2026-11-06:** "approved, go with recs" then "mark as done, put the new version on every project".
