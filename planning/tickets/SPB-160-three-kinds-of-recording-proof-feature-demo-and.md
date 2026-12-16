---
id: SPB-160
title: Three kinds of recording — proof, feature demo and tutorial
type: story
status: in-progress
priority: P2
epic: SPB-155
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-159, SPB-158]
requested_by: 
---

# SPB-160 — Three kinds of recording — proof, feature demo and tutorial

## Context

Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

The skill assumes every video is private proof: the description fires on gates, every video needs a ticket, the path is "then the edge case", captions carry proof-speak ("Edge case", "Nothing is processed in this video"), it never shares, it skips when nothing changed. A tutorial for the Help page or a sprint-review demo has none of those needs. The help videos ran 53-122 s, covered several roles each, opened cold mid-app or on sign-in, and ended on Cancel, a deletion or a blank page. The instructions also pin a version path (the help brief pinned 2.25.0, missing the sign-in cut) and the worked example hard-codes C:/Users/Josh.

## Acceptance criteria

- [x] `startDemo({ kind: "proof" | "demo" | "tutorial" })`; proof behaves as today
- [x] Demo and tutorial need no ticket, write to a shareable folder (e.g. `Desktop\artifacts\tutorials|demos\<project>\`), take a title card and an end card, and warn past their length budget (tutorial about 60 s, demo about 120 s)
- [x] SKILL.md has a Kind section: where each kind gets its path, who may see it, which rules apply (edge case, NOT SHOWN, skip-when-nothing-changed are proof only; one role and one task per tutorial; no real side effects such as sending mail or exports)
- [x] The description triggers on tutorial, how-to, walkthrough, onboarding video and demo the feature, and names when not to use it
- [x] The import path is built from the installed plugin root everywhere (no hard-coded user or version), and `startDemo` warns when the library is not the installed version
- [x] The skill's wording tests are updated and pass

## Notes

Evidence (2026-12-15):
- Kinds: present.mjs KINDS/chooseKind/outputDir/BUDGET (tests "kinds", "folders").
- Proof default unchanged: path recordings\<project>\<ticket>\.
- Demo/tutorial: title + end cards (fixture and Titan Time recordings), length check (`CHECK: ... over the 60 s`).
- SKILL.md rewritten: description triggers, *Which kind*, rules per kind, no real side effects.
- Import from ${CLAUDE_PLUGIN_ROOT}, no versioned paths in the docs. `olderLibrary()` adds an OLD LIBRARY line when an older installed copy is imported (test "an old copy of the library is named").
- Wording tests in screen-demo.test.mjs updated; they pass.
Evidence page: http://studio-box:8765/spb-155-evidence.html (files in C:\Users\josh52\Desktop\artifacts\spb-155\). Tests: `node --test plugins/mendix-agentic/test/` (log: C:\Users\josh52\Desktop\artifacts\spb-155\full-suite.txt).
