---
id: SPB-134
title: "Prove mf-build's step kinds and the queued-call check on tt-proof (11.12.2)"
type: task
status: backlog
priority: P3
epic: 
estimate: M
assignee: josh
labels: [authoring, suite, laptop]
depends_on: []
requested_by: 
---

# SPB-134 — Prove mf-build's step kinds and the queued-call check on tt-proof (11.12.2)

## Context

Split from SPB-056 (2026-12-11): its proof (planning/tools/prove-mf-build-steps.mjs) ran on the 11.12.6 throwaway and an 11.15.0 copy on studio-box, but tt-proof (11.12.2) lives on the laptop, so the 11.12.2 half wasn't run. Until it is, nothing in mf-build's current payloads is proven on 11.12.2: positions still go as x/y there (11.12.6 needed relativeMiddlePoint), and SPB-099's by-path read of the called microflow's /microflowReturnType is unproven there. 11.12.2 refuses unknown keys and answers a refused create success-shaped, so a wrong shape may look like success. Can share a laptop sitting with SPB-077 (also tt-proof).

## Acceptance criteria

- [ ] On tt-proof (11.12.2, `planning\tools\open-app.ps1 -App tt-proof`), `prove-mf-build-steps.mjs tt-proof` sends every step kind (and a non-Void return), saving with `save-app.ps1` (11.12.2 writes stay in memory), and `mx check` has 0 errors after every flow; evidence in `planning/reviews/`
- [ ] `mf-build --compare` matches the spec for every flow; the position shape for 11.12.2 is settled (x/y or `relativeMiddlePoint`) and mf-build sends it per version, with a test
- [ ] SPB-099's refusal works on 11.12.2: a queued call to an Integer-returning flow exits 2 with nothing written; one that returns Nothing builds
- [ ] `scripts.md`, `tested-limits.md` and `research-notes.md` say what is proven on 11.12.2 (a suite change ships as a release)

## Notes
