---
id: SPB-056
title: "Prove mf-build's other step kinds on Studio Pro 11.12.x"
type: task
status: backlog
priority: P3
epic: 
estimate: M
assignee: josh
labels: [authoring, suite]
depends_on: []
requested_by: 
---

# SPB-056 — Prove mf-build's other step kinds on Studio Pro 11.12.x

## Context

Found closing SPB-055 (2026-11-19). mf-build.mjs was built and proven on 11.15 (Ameristar). SPB-055 found its create refused on 11.12.2 and 11.12.6 (string returnType) and fixed that, but only a queued call step was then proven on 11.12.x. Retrieve (with range and sort), create, change, commit, delete, count, log with arguments, var/set, a split and a return value are unproven there; any of them may need a different shape on 11.12.x, and 11.12.2 reports a refusal without the error flag. Until proven, a 11.12.x session using mf-build for those steps should check the reply text and mx check after a save.

## Acceptance criteria

- [ ] A proof script sends an mf-build spec using every step kind (and a non-Void return) on tt-proof (11.12.2) and throwaway (11.12.6), saving with `save-app.ps1` where writes don't save themselves, and `mx check` has 0 errors; evidence saved
- [ ] Any shape that fails is fixed in mf-build per version, with a test, and the proof re-run on 11.15.0 too
- [ ] `scripts.md`'s mf-build section and `tested-limits.md` say which step kinds are proven on which versions

## Notes
