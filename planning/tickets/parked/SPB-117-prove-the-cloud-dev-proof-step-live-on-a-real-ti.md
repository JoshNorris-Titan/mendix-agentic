---
id: SPB-117
title: Prove the cloud-dev proof step live on a real Titan Time deploy
type: task
status: backlog
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: [SPB-103]
requested_by: 
---

# SPB-117 — Prove the cloud-dev proof step live on a real Titan Time deploy

## Context

SPB-103 ports p1 (proof on cloud dev after the deploy, one evidence file, off unless a project setting turns it on). The throwaway app is not on Mendix Cloud, so SPB-103 shows the step off and on locally only (Gate 1, 2026-11-03). Trigger: the first real Titan Time ticket that deploys to cloud dev once Titan Time is on the suite.

## Acceptance criteria

- [ ] 

## Notes

SPB-128 (suite 1.13.0, 2026-11-04): `cloud-dev-proof`'s first kind of evidence, a recording on dev, now uses `screen-demo` with `target: "dev"`, once Titan Time sets `screenDemo.dev` (SPB-142 has the values). Proven on Titan Time's dev with a look-only sign-in demo.
