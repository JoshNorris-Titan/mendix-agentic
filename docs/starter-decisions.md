# Mendix starter: decisions

Status (2026-10-22): layer review finished, every item decided. **Parked before building.** Josh may
add more items first; don't start building skills until he says so.

The full item text lives in `starter-layers-review.html` (open it in a browser). This file holds the
decisions made while reviewing, so a new session can pick up without rereading the conversation.

## Picks

Every item in L0–L9 is **Keep** except two **Drop**s:

- L5: AI assistant connection for end users
- L9: Style-guide research decision pages

End-to-end tests are left out of the starter on purpose.

## Decisions made in review

- **No mxcli anywhere.** The mxcli write guard is gone, and so is the Starlark lint. The L3/L4
  naming and security rules are checked by the Gate 5 reviewer from a written checklist.
- **L0 workspace:** one Mendix checkout, always on main, inside an outer workspace folder that holds
  everything else (mirror, manual, skills, hooks, tools). Claude never commits to the Mendix repo.
  The workspace folder is itself a private git repo with an auto-push Stop hook, which replaces the
  separate backup repo and backup/restore scripts. The mirror is its own repo, nested in the
  workspace and gitignored there.
- **L2 snippets:** none. One page serves several scenarios through conditional visibility. Where a
  section really is copied, every copy has the same `shared_`-prefixed container name, and Claude
  searches for the other copies before editing one. No register, no checker.
- **L3:** pages use only their own module's data, except Core's account and configuration entities.
  A business key goes only on entities that leave the app, and may use a unique validation rule (the
  one exception to "no entity validation rules"). The `SNIPPET_` prefix was removed.
- **L4:** token links are an add-on. Every project starts on local accounts (admin-created with an
  initial password, forced change on first login, forced reset after N days), built so SSO can be
  added later: email is the identifier, data links to the account, and password handling stays in
  Core 903.
- **L5:** email templates are an add-on, and the starter does not depend on email. The status-change
  log is built from day one: a general ChangeLog in Core.
- **L6:** widget-to-browser reference ships trimmed to the general rules, stamped with the Mendix
  version, and rechecked against the installed version by the setup skill.
- **L8 gates:** 1 Understand → 2 Plan (stop; when nothing is open, plan and build share one
  approval) → 3 Build in the mirror (stop; only with the mirror add-on) → 4 Build in the model → 5
  Review → 6 Tests → 7 Ticket summary. "One ticket per session" is softened to "usually".
- **`/design-options` skill (new):** during the plan, it takes the UI element being discussed, has
  3–5 agents each design a different take on it, and builds one local comparison page to choose
  from. The page is very loosely based on
  `C:\Users\Josh\Desktop\artifacts\line-items-discoverability-options.html` (TT-788).
- **L9 mirror:** the fast lane keeps only the "which screens it reaches" check; the screenshot diff
  is dropped. The add-on is **built now**, alongside the day-one skills, and tested against Titan
  Time.

## Skills to build (when unparked)

Entry skill `new-mendix-project` runs scaffold-workspace, scaffold-guardrails, studio-pro-authoring,
scaffold-model-structure, scaffold-security, scaffold-core-module, scaffold-theme,
scaffold-verification and scaffold-gates in order. Add-ons: add-ui-mirror (built now), add-token-links
(needs add-email), add-email, add-sso.
