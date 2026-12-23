---
id: SPB-265
title: Shared Portal connection and the portal-access skill
type: story
status: done
priority: P2
epic: SPB-263
estimate: L
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-265 — Shared Portal connection and the portal-access skill

## Context

Every other skill in the epic needs one connection that knows the allowed actions, how risky each is, and which app it may touch. `lib/mendix-cloud.mjs` sends only GET today, and `release-runbook` says never to ask Josh for a token with `mx:deployment:write`. Josh's decisions replace that rule.

## Acceptance criteria

Approved by Josh on the Project Manager's page, 2026-12-22 (`planning/reviews/spb-265-project-manager.html`), with every recommended answer.

- [x] His token is stored encrypted once per machine, works for every project there, and is never shown in a chat, a log or a saved file
- [x] Asking what Claude can do in the Portal gives a plain list for that project; what can't be checked by looking is marked unknown
- [x] A request about another project's app, or for anything not on the agreed list, is refused before it leaves the machine
- [x] Every Production change, anything that destroys data and any change to people's access waits for his yes to exactly what was shown; changed details or a used yes ask again
- [x] Work that runs without him can only look
- [x] Logs, release notes, deployment summaries and the cloud check still work as they do now, also in projects that haven't updated
- [x] Ships as suite 3.1.0 with tests, a changelog entry and updated docs

## Notes

- **Josh's answers:** a permission box Claude can't answer; delete the two text files once the encrypted copy is proven and the Windows setting once every project on the machine has updated; release without stopping again.
- **No change is on the list yet.** SPB-266 to 269 add theirs to `lib/portal-actions.mjs`; each needs `says` and `check`. Left to them: a backup first (266, 267), secret values given by file and never kept in a plan (268), typed confirmation and creating a project (269).
- **How the yes works:** the guard hook writes a one-time key into the command as it goes to the permission box. A declined command never starts, so nothing holds its key. It stops mistakes, not a program written to get round it.
- **Tried live, Claude Code 2.1.356** (`planning/reviews/spb-265-evidence/live-approval.txt`): a real session, a pretend Production change against a stand-in. Yes: sent once. No: nothing sent. The box also comes up with permissions bypassed; `claude -p` with nobody there is refused.
- **Tried on all five projects, looking only:** `planning/reviews/spb-265-evidence/access.txt`.
- **Three fresh reviews.** The first found that a declined change could still run by another route (the go-ahead was on disk before the answer), which led to the key. The second found that reading settings would have shown the running values of constants. The third found no approval problem. All settled, except that the core text says "by its rules" instead of repeating them (5,000-character limit).
- **Stricter than before:** the cloud skills now refuse `--app` / `--subdomain` for another app than the project's own.
- **Token stored on studio-box-2, 2026-12-22**, from the Windows setting. With it, on Titan Time: `check-logs`, `cloud-read envs` and `settings`, `builds` and `marketplace list` all answered. Suite 2.43.0's `cloud-read` and `builds` still run from `MENDIX_PAT`.
- **Two older bugs found by that check and fixed here:** `check-logs` crashed in every version up to now ("V1 is not defined", 2.43.0 too), and `cloud-read` listed no environments, because Mendix names the list `Environments`.
- **Tests:** suite 633 + 686, starter and planning tools 88. Three time-limited tests failed while another session was driving Studio Pro and passed on their own. The two late bug fixes and the third review's fixes had their own tests, not another review.
- The dependency on SPB-264 moved to SPB-266: only the check of the token's page is left there, and only deploying needs it.
