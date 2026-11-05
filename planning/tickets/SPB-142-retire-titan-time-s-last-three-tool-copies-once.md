---
id: SPB-142
title: "Retire Titan Time's last three tool copies once the suite covers them"
type: task
status: backlog
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [titan-time]
depends_on: [SPB-137, SPB-128, SPB-129, SPB-131]
requested_by: 
---

# SPB-142 — Retire Titan Time's last three tool copies once the suite covers them

## Context

SPB-137 moved Titan Time onto the suite but kept three of its own copies because the suite couldn't yet do what they do: skills/screen-demo (records the mirror and cloud dev; SPB-128), skills/pre-commit-check (lint on 11.12, its duplicated-region check; SPB-129) and hooks/guard-exec.sh (blocks mxcli model writes; SPB-131). hooks/post-write-remind.sh carries the mirrored-regions warning (SPB-129 pc7). When those ship, Titan Time sets the new settings and these copies are removed from main\.claude on a branch Josh pushes.

## Acceptance criteria

- [ ] Titan Time sets whatever settings SPB-128, SPB-129 and SPB-131 add for what its copies did (screen-demo target and dev sign-in, lint at pre-commit and its duplicated-region check, the command-write guard)
- [ ] `skills/screen-demo`, `skills/pre-commit-check`, `hooks/guard-exec.sh` and `hooks/post-write-remind.sh` are gone from `main\.claude` (and their wiring from both settings files) on a branch Josh pushes
- [ ] A session in the workspace still refuses an mxcli model write and still records a screen demo on the mirror

## Notes

SPB-128 shipped in suite 1.13.0 (2026-11-04). The screen-demo settings Titan Time needs (proven on cloud dev in SPB-128; `reviews/spb-128-evidence/dev-proof-settings.json`): `"screenDemo": { "target": "mirror", "mirrorPort": 5173, "dev": { "url": "https://titantime100-development.mendixcloud.com", "signInPath": "/", "usernameField": ".mx-name-txtLoginUsername input", "passwordField": ".mx-name-textBox2 input", "signInButton": ".mx-name-btnSignIn", "passwordEnv": "TT_PASS", "changeAccounts": ["manual_consultant", "manual_consultant2", "manual_consultant3", "manual_pm", "manual_pm2", "manual_hr", "manual_tm"] } }`. Titan's copy also carries a Dev evidence section (EVIDENCE.md at Gate 6); the suite's `cloud-dev-proof` covers that with `cloud.proofOnDev: true` and `cloud.appId`.
