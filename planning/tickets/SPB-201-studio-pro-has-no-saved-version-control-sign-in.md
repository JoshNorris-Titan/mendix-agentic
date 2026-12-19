---
id: SPB-201
title: Studio Pro has no saved version-control sign-in on studio-box-2
type: task
status: in-progress
priority: P2
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-201 — Studio Pro has no saved version-control sign-in on studio-box-2

## Context

From SPB-150 (2026-12-17). The Windows user josh52 on studio-box-2 has no saved Studio Pro version-control sign-in, so every Studio Pro commit, pull or push the suite drives stops at the Sign In box (since 2.35.0 it cancels the box and reports it). Only Josh can sign in. It may hold for studio-box-1 too.

## Acceptance criteria

- [x] Josh has signed in once in Studio Pro on studio-box-2 with 'Keep me signed in' (and on studio-box-1 if it also asks)
- [ ] A commit through the suite on a proof copy there no longer meets the Sign In box

## Notes

**2026-12-18 (evening)**
- Josh signed in with Keep me signed in on studio-box-2 (in the throwaway, opened by its opener task) and on studio-box-1 (throwaway opened with planning/tools/open-app.ps1 through a one-off interactive task, since box 1's own opener task fails: old open-1112.ps1 with suite 2.22.0, `Enter-VersionLaunch` not recognized).
- Criterion 2 not yet shown. The throwaway's remote is a local bare repo, so it never reaches the team server. On studio-box-2, Titan Time's hourly automatic fetch (11.12.6 log, GitCredentialMxEnv.exe) still got HTTP 401 at 22:25, after the sign-in (~21:54). Titan Time was started before the sign-in; whether a Studio Pro started after it fetches without 401 is the open check.
- Next check: after Titan Time next starts on either box (it opens at sign-in), its log's automatic fetches should stop failing with 401 (`Select-String 401` in %LOCALAPPDATA%\Mendix\log\11.12.6\log.txt). If they still fail, the sign-in isn't saved for git and this needs another look.

