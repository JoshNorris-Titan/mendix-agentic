SPB-190 evidence (2026-11-05). No Studio Pro: the 11.12.6 and 11.15 answers are a fake connection built from
SPB-162's recorded behaviour (research-notes, tested-limits.md: 11.12.x requires documents, refuses filters and {},
answers "Could not find '<name>'" for an unknown name).

Criteria (derived; the ticket's were blank):
1. Every place named in the ticket gives both shapes by version: hooks/error-gate.mjs (block message, built by
   errorCheckCalls in hooks/lib.mjs), studio-pro-authoring/SKILL.md, agents/model-reviewer.md, reference/domain-model.md,
   microflows.md, expressions-and-errors.md (one table of both shapes plus the 11.12.x whole-app procedure, matching the
   starter's manual-steps.md "The whole-app error check"), scripts/check-all.mjs. Also fixed the two whole-app mentions
   with the same fault: gate-6-verify/SKILL.md and reference/view-entities-oql.md; scripts.md documents check-all.
2. The error gate picks the shape from studioProVersion (both when it isn't set): 1-error-gate-block-by-version.txt.
3. check-all.mjs sends documents with each document's type on 11.12.x, filters on 11.15, falls back from filters
   to documents when no version is set and filters are refused, and reports "Could not find" as NOT FOUND (not CLEAN):
   test/check-all.test.mjs against a fake connection.
4. Tests: 2-tests.txt (check-all, hooks, instruction-texts: 31 pass). Full suite: 362 pass before SPB-200.
