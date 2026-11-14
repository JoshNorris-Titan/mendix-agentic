---
id: SPB-267
title: "Six gates in every project: the mirror gate and its machinery leave the suite, Gate 2 plans, auto-approve, prove compares with the approved design"
type: story
status: done
priority: P1
epic: SPB-265
estimate: XL
assignee: josh
labels: [workflow, mirror]
depends_on: []
requested_by: 
---

# SPB-267 — Six gates in every project: the mirror gate and its machinery leave the suite, Gate 2 plans, auto-approve, prove compares with the approved design

## Context

Child of SPB-265; Josh's decisions in SPB-265 Notes. Suite only (plugins/mendix-agentic) except Gate 1 and design-options (SPB-266). Gates 1 understand, 2 plan, 3 build, 4 review, 5 prove, 6 summary; remove mirror/, gate-3-mirror, port hooks, nightly, mirror settings, styling fast lane; auto-approve rules; prove step: real-app screenshot beside approved design, style-reach list with before/after pictures where allowRunApp; screen demo target: local app or a deployed environment by address.

## Acceptance criteria

- [x] The suite has six gates with the same numbers everywhere: `gate-1-understand`, `gate-2-plan`, `gate-3-build`, `gate-4-review`, `gate-5-prove`, `gate-6-summary`. `gate-3-mirror` is gone. `lib/settings.mjs` STEPS holds the six gates, and SKIPPABLE is `["plan"]`.
- [x] `mirror/`, its checks, the nightly run, the port hooks and the styling fast lane are removed from `plugins/mendix-agentic`. Every remaining "mirror" mention is history or the retired-settings list (grep on main).
- [x] Retired settings are listed by `retiredSettings()` and shown in the doctor's `== settings ==` section. A hands-off run refuses while any remain. `mirror.mendixInstall` is read as `studioProInstall`.
- [x] Gate 2 reads `approval.answer` from `work/gate-1/<TICKET>.json`: the file wins over chat words, and only the latest round counts. "approved-auto-approve" writes `Auto-approve: yes` and the plan goes through unless it finds something Gate 1 never mentioned.
- [x] An approved plan's `## Approvals` section can only be written by the review page: the hook refuses edits, writes and shell writes to it, and any other change to the plan voids the approval. Gate results carry version marker 2.
- [x] Gate 5 compares the real app's screenshot with the Gate 1 design. `style-reach.mjs` lists the pages a styling change can reach, with its known misses documented.
- [x] `screenDemo.target` is `app` or `deployed`. The old values are read as aliases. A deployed address must be a non-production mendixcloud or sandbox host.
- [x] The README, `core.md`, research notes and `docs/starter-decisions.md` are updated. Tests on main after the merge: suite 449/449, starter 7/7.
- [x] Ships in suite 2.0.0 (released 2026-11-13, commit 91d34e5, tag mendix-agentic--v2.0.0; release notes reviewed by a fresh agent, corrections in 7c494b2).

## Notes

**Evidence (2026-11-13, orchestrator).**
- Branch `worktree-agent-a9ef91f4c6706bdfe`: commits 0498ddc, 7eab811 (review round 1) and cef0b4d (round 2). Merged to main with --no-ff in 2512e3d; evidence in `planning/reviews/spb-267-evidence/`.
- Reviews:
  - High review, then a medium re-review: findings fixed in two rounds.
  - I re-ran the reviewer's probes myself: approval hash (a change to the tail, the heading, mid-plan or a mirror line all change the hash; extra blank lines in the body don't, which is harmless), renames, and env (every bad address refused).
- Doctor on the real settings files: Titan Time 8 warnings, WebCoQuote 8, Ameristar 1, DataConnect 1, Brookfield 0 (taken up in SPB-269).
- Follow-ups filed:
  - style-reach: SPB-270, 271, 272
  - Playwright installer: SPB-273
  - screenshot script: SPB-274
  - live proof: SPB-275
