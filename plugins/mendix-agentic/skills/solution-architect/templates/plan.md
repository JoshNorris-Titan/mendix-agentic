# {{TICKET}} — {{TITLE}}

**Status:** plan, awaiting approval · **Updated:** {{DATE}}

## Summary and acceptance criteria

{{APPROVED_SUMMARY}}

**Acceptance criteria** (unchanged from the Project Manager's page):

- AC1:

Project Manager page: {{PROJECT_MANAGER_PAGE_PATH | none: hands-off run}}
Design page: {{DESIGN_PAGE_PATH | none: no screen changes | none: hands-off run}}

## Requirements

What has to be true when this is done, one line each, numbered so review and the summary can
point at them.

1.

## Out of scope

## Documents this touches

One row per model document or file. Kind: microflow, page, domain model, security, constant,
scheduled event, file, … Change: new / modified / deleted.

| Document | Module | Kind | Change |
|---|---|---|---|

## Security changes for Josh's approval

Every access rule change that gives more access (new rule, wider or removed XPath, more member or
default rights, create or delete allowed, a role added), in plain words: who gains what, on which
entity, Claude's step or Josh's Studio Pro step. "None" when nothing widens. Reductions go in
Requirements, not here.

## Approach

A few sentences. For a bug: which known trap (`studio-pro-authoring` Traps table,
`reference/tested-limits.md`) matches the symptom, or "known traps checked: none match"; then the one hypothesis, the specific evidence for it (quoted, not
paraphrased), what would disprove it, and a confidence. If Josh has disagreed with an earlier
hypothesis, say what his disagreement ruled out and how this one follows from it.

## Decision log

One entry per call that was genuinely open. A decision with no alternative is not a decision.

- **Decision:**
  **Why:**
  **Alternatives:**
  **Reversibility:**

## How we'll know it worked

- **Each criterion:** AC1 — how QA will check it (screen and role, test, or Josh); …
- **Claude checks:** error check clean on every document above; …
- **Claude runs:** unit tests …; the changed screens as …, beside the approved design;
  for a theme change, the screens the style can reach (before and after pictures where the
  project allows running the app)
- **Temporary check:** none | what only the running app can show, and its own flow (and page), `ZZ_<TICKET>_…`:
  nothing added to an existing page, flow or menu; deleted before anything is committed
- **Needs Josh:** …
- **Demo** (recorded in the local app during QA, or in the deployed environment once
  deployed, as `screenDemo.target` says): the roles; the path through the feature; the one edge
  case worth seeing; for a flow that opens or returns to a page at its end, **start screens:**
  every screen that can start it, from the model (callers, buttons, menu items), each recorded
  once | none: nothing a user sees changes

## Review

**Tier:** cosmetic | logic | risk surface — {{why; for cosmetic, what is touched, with no word that starts with logic or risk, such as "logical" or "at-risk" (QA)}}
**Level:** 1–5 — {{why}}; at 4–5, the angles.
**Plan critique:** not needed | done (findings below)

## Segments

Only for large changes: scope (documents owned), handoff prompt, dependencies, and whether the
segments run in parallel or one after another.

## Status

Where the work stands, for a session that picks it up later: role reached, what is done, what
is next, anything waiting on Josh. Updated by `/handoff` and by every role.
