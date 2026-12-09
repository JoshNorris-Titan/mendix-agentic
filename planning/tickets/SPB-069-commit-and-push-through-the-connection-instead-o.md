---
id: SPB-069
title: "Commit and push through the connection instead of clicking Studio Pro's Commit window"
type: story
status: in-progress
priority: P1
epic: SPB-066
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-069 — Commit and push through the connection instead of clicking Studio Pro's Commit window

## Context

vc_commit and vc_push over the connection commit silently with Studio Pro's mx_metadata note and push (proven on the 11.17 copy 2026-12-09), so sp-commit.ps1 and sp-merge's commit and push steps can go on 11.15 and 11.17. Pull, merge, abort, conclude and revert have no connection route and stay.

## Acceptance criteria

- [ ] On 11.15 and 11.17, commit.mjs --via studio-pro and vc.mjs commit, commit -Local and push go through `vc_commit` / `vc_push`, with no Studio Pro window touched
- [ ] Each is confirmed by git: the remote branch matches and the commit has its mx_metadata note
- [ ] Behind the remote, the pull and combine still go through Studio Pro's window; 11.12 still uses sp-commit.ps1
- [ ] Claude calling `vc_*` directly is still refused; guard tests cover it
- [ ] Proven on `throwaway-1117` and an 11.15 copy, pushing only to local bare remotes

## Notes
