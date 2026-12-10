---
id: SPB-074
title: "Studio Pro's version-control sign-in box — detect it before a connection commit, and the connection route on 11.15"
type: spike
status: in-progress
priority: P3
epic: SPB-066
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-074 — Commit and push through the connection on Studio Pro 11.15 — the sign-in box

## Context

SPB-069 found that on 11.15 the connection's own commit asks for version-control credentials in a sign-in box inside Studio Pro, even for a local bare remote, and waits there. The connection gives up after 30 s; the commit lands only once the box is answered, and a second attempt queues behind it. So 11.15 keeps Studio Pro's Commit window (sp-merge.ps1, sp-commit.ps1) and the connection route starts at 11.17. Trigger to pick this up: a project on 11.15 wants commits without the window. Question: does the box appear on a real team server with saved credentials, and can the suite detect it before committing?

## Acceptance criteria

- [ ] 

## Notes

**From SPB-072 (2026-12-09):** 11.17 shows the same box. On studio-box's new Windows user, Studio Pro asked for version-control credentials for a `file://` bare remote; `vc_commit` timed out behind it twice (and the first `mendix_app` run with it), and the commit landed the moment the box was answered (placeholder login, Keep me signed in: Yes). After that the push went through. So the box looks like a once-per-Windows-user prompt, not an 11.15 limit: the SPB-069 11.15 trial may simply have been its first time. Worth doing: before `vc_commit`, look for a `Sign In` window in Studio Pro (UI Automation, read-only) and refuse with "answer Studio Pro's sign-in box first" instead of timing out; then retry 11.15 with the box answered once.
