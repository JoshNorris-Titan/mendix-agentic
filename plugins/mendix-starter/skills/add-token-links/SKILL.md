---
name: add-token-links
description: Add-on for a mendix-starter app — emailed links that let a person without an account view and act on one record (approve, reject, confirm, comment), for any record type. Anonymous users get no stored data at all: the landing flow checks the token on the server and fills non-persistent objects, every action re-checks it, and tokens are hashed, expiring and single-purpose, with Referrer-Policy no-referrer. Needs add-email first. Use when Josh says "add token links", "let the customer approve from the email", "a link for people without an account", or a ticket needs outside people to act on a record.
---

# Add token links

One run per record type and purpose (for example: customers approve an order). The design and
the reasons for it are in `reference/token-link-design.md`; read it whole before planning.

The rule that matters: **the anonymous role has no access rule on any stored entity.** A
row-constrained anonymous rule cannot tell one visitor from another, so it exposes every matching
record. Everything a visitor sees is copied into non-persistent objects by a flow that has just
checked the token.

## 1. Check add-email is in, and stop if it is not

All of these, read-only:

- `list_modules` shows `Email_Connector` and `CommunityCommons`.
- Core's domain model has `Core.AccessLink` with an indexed `TokenHash`, and it has no access rules.
- `ped_find_document` finds `Core.SUB_AccessLink_Issue` and `Core.SUB_AccessLink_Find`.
- Project security has guest access on with an `Anonymous` user role.
- `docs/email-catalog.md` exists in the workspace.

If any is missing, stop and tell Josh: "Token links need the email add-on first
(`mendix-starter:add-email`)." Do not build a partial version.

## 2. Ask Josh, in one message, with defaults

- **Record type** (`<Mod>.<Rec>`) and **purpose** (one name per action set, e.g. `OrderApproval`).
- **Who receives the link** (which email field, which trigger sends it).
- **What the visitor sees**: the fields, nothing else. Default: the fewest that let them decide.
- **What they can do**: each action, any input (a comment), and which existing sub-flow does it.
- **When the record stops being actionable** (the states).
- **Lifetime**: default 168 hours. **Use**: single use, consumed when the action completes.

## 3. Plan and build

The suite's roles apply: security tier, review level 5, plan critique before Josh reads the plan. Build from
the design reference: the link specialization (no rules), the view and input entities (anonymous
rules on these only, default None), the issue, open, action and revoke flows, the two pages, the
module role, the constant, the template and its catalog entry, the unit tests.

Order matters on 11.15.0: add each entity, then each access rule with its own `add`, then read the
rules back (a rule inside the entity's `add` is silently dropped). Format every flow and
error-check every document.

## Manual steps for Josh

- **Studio Pro:** anything the connection refused (module role on the `Anonymous` user role if the
  project-security write is refused).
- **Each environment, before the first link is sent:** Portal: `<Mod>.CONST_<Rec>LinkHours` if not
  the default; confirm `Referrer-Policy: no-referrer` (Environment Details → Network → HTTP
  Headers). In the app: Mx Model Reflection → Synchronize the module; import the template.
- **Accept the guest-access security recommendation** in Studio Pro if it shows, recording why
  (token links; anonymous role reads no stored data).

## Checks

Report each as passed, failed or not run, with the call and what it showed:

1. **add-email present** (step 1 all true).
2. **Error check** clean on every document written.
3. **No anonymous rule on stored data**: read every entity's rules in every module; the anonymous
   module roles appear only on the view and input entities, each with default None.
4. **Link entity locked**: `<Mod>.<Rec>Link` and `Core.AccessLink` have no access rules.
5. **Every action re-checks**: each action flow (`ACT_<Rec>Link_<Act>`) calls
   `Core.SUB_AccessLink_Find` and the actionable check before its first change (read it back).
6. **Unit tests pass** through the remote API (`qa-tester`).
7. **Local run** (allowRunApp): as an anonymous visitor, a valid link (from
   `ACT_<Rec>Link_IssueForTest`, shown on screen and never logged) shows only the listed
   fields; a wrong token, a used link and an expired link all show the same invalid-link page.
8. **Header** (deployed environments): `cloud-read.mjs check-register` reports
   `Referrer-Policy` present; not run locally (the header is set in the Portal).
