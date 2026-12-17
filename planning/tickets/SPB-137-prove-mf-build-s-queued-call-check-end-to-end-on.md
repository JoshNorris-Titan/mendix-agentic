---
id: SPB-137
title: "Prove mf-build's queued-call check end to end on 11.17"
type: task
status: cancelled
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, 11.17]
depends_on: []
requested_by: 
---

# SPB-137 — Prove mf-build's queued-call check end to end on 11.17

## Context

From SPB-099 (2026-12-11): mf-build refuses a queued call to a value-returning microflow by reading the called microflow's return type. On 11.17 returnTypeOf reads the microflowReturnType shape from a whole read, seen only in the SPB-070 fixture; the script-connection read path on 11.17 isn't tested end to end. If the shape differs live, the check may refuse a good spec or pass a bad one.

## Acceptance criteria

- [ ] On an 11.17.0 app (throwaway copy), `mf-build` refuses a queued call to an Integer-returning microflow (exit 2, nothing written) and builds one to a microflow that returns Nothing; `mx check` 0 errors; evidence saved
- [ ] The live 11.17 read of `microflowReturnType` is compared with the SPB-070 fixture; if it differs, `returnTypeOf` is fixed with a test
- [ ] `scripts.md` and `studio-pro-11.17.md` say it is proven on 11.17

## Notes

Cancelled 2026-12-17: Josh dropped the tickets that only test something already built. The live check described here was not done.
