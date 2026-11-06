---
id: SPB-245
title: Confirm version-control steps in the session instead of a Windows popup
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

# SPB-245 — Confirm version-control steps in the session instead of a Windows popup

## Context

Josh, 2026-11-06, WebCoQuote: the Yes/No popup vc.mjs shows before every step timed out twice unseen (run from Bash, then the guard refused a retry). Josh asked: 'can you adjust the recent version control changes so that the confirmation is given through the session instead of the popup?'

## Acceptance criteria

- [x] Gate 1 approved (`planning/reviews/spb-245-gate-1.html`)
- [x] The Yes/No popup is gone: `vc.mjs` shows no box for any step
- [x] Josh's message asking for the step is the go-ahead (one message, per his Gate 1 answer); a message that doesn't ask is still refused
- [x] `vc.mjs` prints what it is doing (project, checkout, branch, step, commit message) before it acts
- [x] Proven on a proof copy of the throwaway app: commit and push, pull, a refusal, a second run on the same message, a run for another project
- [x] Suite release 1.23.0 (version, CHANGELOG, SKILL.md, README, core.md, the floor rule text); plugin tests pass
- [x] Fresh-context review run and its findings dealt with
- [x] Josh approves the evidence page

## Notes

**Gate 1 answers (Josh, 2026-11-06):** "approved, just 1message would work. the popup should be removed. no". So: Q1 one message, the ask is the go-ahead; Q2 popup removed; Q3 (how long a summary is good for) moot with one message.

**Built, 2026-11-06.** `vc.mjs`'s `confirmWithJosh` (WScript.Shell Popup) replaced by `announce`, which prints the facts.
With the box gone, reviews found that reading his message had become the only check, and it was tightened
(`lib/vc-pass.mjs`, `hooks/guard-vc.mjs`):
- the one-use pass belongs to the workspace the command runs in (its own file per workspace), and a session in a
  workspace may run version control only there;
- one message allows each step once: `vc.mjs` spends it when it takes the pass and gives it back if it ends without
  success before acting; the shared record is written under a lock;
- "commit to …" is a commit only when it names where or the sentence also asks to push.
Not tightened, and said so in the CHANGELOG: text pasted into his message reads as his own words (real transcripts
don't mark pasted text: checked); another session in the same workspace getting round the guard isn't stopped.

**Reviews:** seven fresh-context rounds, each finding fixed or listed as a known limit on the evidence page (round 2 found the box's removal left reading
his words as the only check; rounds 3–5 found problems in the tightening itself, which were reworked or taken out).

**Evidence** in `planning/reviews/spb-245-evidence/`:
- `proof.txt`: through the real guard (a typed-message transcript) and `vc.mjs` on `C:\Users\Josh\Mendix\spb-240-proof`
  (branch `spb-243-proof`), Studio Pro 11.12.6 open on it. The last block, headed "FINAL CODE", is the final code: F "commit to main and push" on another branch refused, retry not used up; D asked in another project's session, refused; A "looks good, carry on" refused; B "commit and push it"
  committed and pushed with no box, level with the server, Studio Pro note yes; E the same message's second commit
  refused; C "pull the latest" pulled a teammate's commit with no box.
- `suite-tests.txt`: the plugin's full test run.

**Found on the way:** SPB-247, a plain pull with uncommitted changes leaves Studio Pro's Warning open and hangs
(pre-existing; not this ticket's change).

**Approved, 2026-11-06:** Josh on `planning/reviews/spb-245-evidence.html`: "approved, release it and roll out to WebCoQuote". Rollout of 1.23.0 to WebCoQuote is its own ticket.
