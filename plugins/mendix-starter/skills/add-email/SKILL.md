---
name: add-email
description: Add-on for a mendix-starter app that needs to send email — first settles with Josh how email is sent (Studio Pro's built-in Send Email activity, or the Email Connector with templates), then builds sending, the email catalog doc, and welcome and password-reset emails that carry a single-use, expiring set-password link (never the password). Also builds the hashed access-link machinery that add-token-links reuses. Use when Josh says "add email", "the app needs to send mail", "set up welcome emails", "password reset emails", or before add-token-links.
---

# Add email

The starter does not depend on email; this add-on is run when an app needs it.

## First: how email is sent (Josh decides, per app)

The sending mechanism is **not decided for the starter**. Settle it in the plan of the ticket that
adds email, and record the choice in the plan's decision log and in `docs/email-catalog.md`.
Check the current Mendix guidance first (Studio Pro's `send-email-common` skill over the
connection, and the Marketplace page of each module), because it changes between versions.

| | **A. Built-in Send Email activity** | **B. Email Connector with templates** |
|---|---|---|
| What it is | Studio Pro's own activity; Mendix's 11.15 skill recommends it | Marketplace module; wording in database templates looked up by name |
| Good for | Few emails, wording that changes with releases, fewer modules to maintain | Many emails, wording an admin edits without a release, queued sending, received mail |
| Costs | Wording changes need a release; check what it supports for queueing, retries and mailbox auth on the installed version | Four Marketplace modules (Email Connector, Mx Model Reflection, Community Commons, Encryption) and per-environment setup |

`reference/email-design.md` is written for option B. For option A, keep everything in it that is
not about the Email Connector (the catalog, the access links, the set-password flow, the security
and the tests) and send through the Send Email activity instead; mark the steps that change.

## What it builds, either way

1. **Sending** through the chosen mechanism, from one configured address, with a failure logged
   as an error (never silent).
2. The **email catalog** (`docs/email-catalog.md`): every email, who gets it, what triggers it.
3. **Welcome and password-reset emails** for local accounts: each carries a set-password link
   that is single-use, expires, and is stored only as a hash. No email ever carries a password.

The suite's roles apply: this is a risk-surface change (Marketplace modules, security, constants, a scheduled
event). Run it as a ticket: the Project Manager first, then a plan at review level 4 or 5 with the plan
critique, built from this skill.

## Before starting

- `scaffold-security` and `scaffold-core-module` are done: the account entity, Core 903's password
  flows and Core's after-startup and scheduled-event patterns exist. Read them live; names below
  that differ in the app follow the app.
- `new-mendix-project` step 9 (environments) is done: the register exists, so the new constants, the queue event and
  the header get rows in the same change.
- The sending mechanism is decided (above). For option B, no other email module is installed
  (IMAP/POP3, Email Module with Templates): remove first.

## Build

Follow `reference/email-design.md` (option B as written; option A as adapted above). In order:

1. **Modules** (option B). Install Mx Model Reflection, Community Commons, Encryption, Email Connector through
   the `install_marketplace_module` handler (`execute_handler`; needs the module's version ID from
   the Marketplace search handler) *(unverified on 11.15)*. If the handler refuses, Josh installs
   them in Studio Pro in that order. Record each module and version in the plan.
2. **Domain model, then rules.** Core's entities in 902 and 904; the access rules each with their
   own `add` (a rule inside a new entity's add is dropped on 11.15.0); read every rule back.
   `Core.AccessLink` and `Core.SetPasswordLink` get **no** rules.
3. **Flows** in 904, 902, 903 as specified; microflow URL `set-password` on `NAV_SetPassword`.
   Format each flow (`mendix-microflow-format`) and error-check each document.
4. **Pages**: `Core.SetPassword_NewEdit`, `Core.PasswordResetRequest_NewEdit`,
   `Core.LinkInvalid_View`, using the project's own layouts and no Atlas classes; a "Forgot
   password?" link on the sign-in page; "Resend welcome" on the account admin page; a button to
   `Email_Connector.Email_Connector_Overview` on the Administrator home page.
5. **Security**: guest access on with the `Anonymous` user role → `Core.Anonymous`; roles on the
   three pages and three flows; Email Connector and Mx Model Reflection admin roles to the
   Administrator user role only.
6. **Constants** in Core 998; the account-creation flow changed to send the welcome email.
7. **Unit tests** in Core 995 (listed in the design reference).
8. **Scheduled event**: Claude creates `Core.SendQueuedEmails` with the suite's `jobs.mjs`, every
   2 minutes, disabled in the model (a local run sends no mail on its own), and moves it into
   `997. Scheduled Events`, the same way as the change-log prune
   (`../scaffold-core-module/reference/scheduled-jobs.md` → *Creating the event*):
   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/jobs.mjs event-new Core.SendQueuedEmails Core.SCE_SendQueuedEmails_Guarded --every-minutes 2 --doc "Sends queued email (Email Connector)."
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/restructure.mjs plan move Core.SendQueuedEmails --to "Core/997. Scheduled Events" --out work/move-send-queued-emails.json
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/restructure.mjs apply --plan work/move-send-queued-emails.json
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/jobs.mjs show event Core.SendQueuedEmails
   ```
   If `jobs.mjs` is refused (no model service, or no write approval), park the event as
   `scheduled-jobs.md` says: a row with its exact shape (name, folder, microflow, every 2 minutes,
   time zone `Server`, disabled) under Sitting B6 in `work/handoff.md` in a setup run, or under
   *Manual steps for Josh* below when this skill runs as its own ticket.
9. **Docs**: `docs/email-catalog.md` from `templates/email-catalog.md`; register rows for the four
   constants, the queue event (on wherever outbound email is allowed) and
   `Referrer-Policy: no-referrer`.

## Manual steps for Josh (Studio Pro and per environment)

Written for option B; with option A, drop the Mx Model Reflection, Email Connector mailbox and
template-import steps and configure the Send Email activity's mail server per environment instead.

- **Studio Pro:** set a dev-only `Encryption.EncryptionKey` (32 random characters) in the local run
  configuration if the app will not start without it. Never a real environment's key.
- **Studio Pro, if the connection refused them:** the Marketplace installs; guest access and the
  guest user role.
- **Each environment, before its first email** (also listed in the release runbook):
  1. Portal: set and mask `Encryption.EncryptionKey`; set `Core.CONST_EmailFromAddress`; switch
     `SendQueuedEmails` on; add the `Referrer-Policy: no-referrer` header.
  2. In the app as Administrator: Mx Model Reflection → tick Core (and any module with email data)
     → Synchronize.
  3. Email Connector → Send Email: add the mailbox for `CONST_EmailFromAddress` (Microsoft 365:
     OAuth through Entra ID; never a personal password); turn on "Sanitize email to prevent XSS".
  4. Email Connector → Templates: import `Account_Welcome` and `Account_PasswordReset` (wording in
     the catalog), and record the environment in the catalog.

## Checks

Report each as passed, failed or not run, with the call and what it showed:

1. **Error check** clean on every document written (`ped_check_errors` per document).
2. **No rules on stored link data**: `Core.AccessLink` and `Core.SetPasswordLink` read back with an
   empty `accessRules`; the anonymous module role has rules only on the three non-persistent
   entities, each with default None.
3. **No password in any email**: the welcome and reset flows put only `LinkURL` and names into
   `Core.EmailData`; the account-creation flow no longer takes a typed password.
4. **Unit tests pass** through the Unit Testing remote API (`qa-tester`).
5. **Local run** (allowRunApp): the app starts; opening `/p/set-password?token=wrong` as an
   anonymous visitor shows the invalid-link page.
6. **Real email** (Josh, on the first Cloud environment with a mailbox): the welcome email arrives,
   the link sets a password once, the second use shows the invalid-link page, the reset request
   gives the same message for a known and an unknown address.
7. **Register**: rows for the four constants, the event and the header exist.
