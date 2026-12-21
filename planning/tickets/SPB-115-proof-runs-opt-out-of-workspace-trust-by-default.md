---
id: SPB-115
title: Proof runs opt out of workspace trust by default, and workspace-doctor shows the trust state
type: story
status: done
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-115 — Proof runs opt out of workspace trust by default, and workspace-doctor shows the trust state

## Context

Follow-ups from SPB-105 (2.27.0): kickoff now trusts every workspace unless trustWorkspace is false. A proof copy made for a test may not want to be trusted in Claude Code by default, and nothing outside kickoff shows whether a workspace is trusted (node lib/workspace-trust.mjs --check only by hand).

## Acceptance criteria

- [x] Josh decides whether proof copies (the throwaway, *-proof copies) default to `trustWorkspace: false`; if yes, the copy steps or the setting's default say so
- [x] `workspace-doctor.mjs` prints whether the workspace is trusted in Claude Code and whether `trustWorkspace` opts it out, with a test

## Notes

Evidence (2026-12-21): Josh decided yes (proof copies opt out). planning/reviews/SPB-115-evidence/. Commits f22a0a71, 40726d82, 8397598a, merged to main. Default in lib/settings.mjs (isProofCopy by folder name: proof or throwaway as a word; unset trustWorkspace reads false; true opts back in); docs in CLAUDE.md "Proving a change", README, studio-pro-authoring SKILL.md and scripts.md, upgrade-suite SKILL.md. workspace-doctor.mjs Claude Code trust section; tests in proof-copy-trust.test.mjs (14). Two no-context reviews; the second found only low items, fixed; I re-ran its normalize probe on the final code (every proof case false, real projects true). On studio-box-2 spb-throwaway is already trusted (C:/ and c:/ entries) and now WARNs in the doctor; the suite never removes trust. Known limits: 8.3 short folder names and run-together names (ProofPoint) aren't recognised. Released in mendix-agentic 2.41.0 / mendix-starter 2.3.7 (527b2b29, 2026-12-21).
