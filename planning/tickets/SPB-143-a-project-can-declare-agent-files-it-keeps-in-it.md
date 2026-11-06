---
id: SPB-143
title: A project can declare agent files it keeps in its checkout on purpose
type: story
status: done
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [titan-time]
depends_on: []
requested_by: 
---

# SPB-143 — A project can declare agent files it keeps in its checkout on purpose

## Context

Titan Time keeps .claude\ and CLAUDE.md inside its Mendix checkout on purpose: they are its team's own tooling, tracked in the app's repo (SPB-112 row mr13). workspace-doctor.mjs warns on every one (STRAYS), and the reviewer flags them as files that shouldn't ship, so Titan's doctor can never pass clean and a real stray would hide among known warnings. Titan's CLAUDE.md now says so as a project rule (SPB-137), but the checks still warn. A setting naming the agent files the project keeps in its checkout, read by the doctor and the reviewer, would make a real stray stand out again.

## Acceptance criteria

- [x] A setting names the agent files a project keeps in its checkout on purpose, and the README's settings table lists it
- [x] `workspace-doctor.mjs` and the reviewer treat those as allowed (shown, not warned) and still warn on any other stray
- [x] Titan Time sets it, and its doctor run has no stray warnings

## Notes

SPB-137 (2026-11-04): the real Titan Time doctor warns on five: `CLAUDE.md` and `.claude` (tracked on purpose), and `AGENTS.md`, `.mcp.json` and `.ai-context` (gitignored in the checkout, so they can't ship; the doctor's "they would ship with the app" is wrong for them). The doctor could check `git check-ignore` before warning, as well as reading the new setting.

SPB-144 close-out (2026-11-04): the reviewer half already works through the project's rule files. Suite 1.15.0 hands every reviewer `workflow.rules`, and on the Titan Time proof copy the reviewer left `.claude`/`CLAUDE.md` in the checkout alone ("intentional per the project rules"). What is left is the doctor. When the setting lands, the reviewer can read it as well, and the setting should go in the review brief (`lib/settings.mjs` `reviewBrief`).

Closed 2026-11-05: shipped in 1.18.0; Titan Time's .claude/mendix-project.json sets keepInCheckout ["CLAUDE.md", ".claude"] and the 1.18.0 doctor reports All clear (planning/reviews/rollout-1.18.0/titan-time-doctor.txt).
