---
name: new-mendix-project
description: Start a new Mendix app the mendix-starter way — runs the setup skills in order (workspace, authoring check, model structure, security, Core module, theme, mirror, verification, environments, gates), each with its own checks, stopping for Josh wherever a step is his, and ends by naming the add-ons available later. Use when Josh says "start a new Mendix project", "set up a new app", "new-mendix-project", or "/new-mendix-project".
---

# New Mendix project

Runs the starter's setup steps in order. Each step is its own skill with its own checks; this
skill only sequences them and keeps track. It writes progress to `work/setup.md` in the
workspace (created in step 1), so a cleared session resumes where it stopped.

**Before step 1:** check the newest released Studio Pro version and whether it is installed
(the `scaffold-workspace` skill does this). Never assume a version.

| Step | Skill | Needs Josh for | Done when |
|---|---|---|---|
| 1 | `mendix-starter:scaffold-workspace` | the app name and purpose; downloading or creating the app in Studio Pro; the trust prompt | its four checks pass |
| 2 | `mendix-starter:studio-pro-authoring` → re-test | approving the write tests (throwaway module) and deleting it afterwards | `reference/tested-limits.md` has a section for this Studio Pro version, or one already exists |
| 3 | `mendix-starter:scaffold-model-structure` | the roles and the main business objects | modules and folders exist; error check clean |
| 4 | `mendix-starter:scaffold-security` | roles' names, admin account; any manual Studio Pro steps it lists | its checks pass; no Mendix security recommendations left |
| 5 | `mendix-starter:scaffold-core-module` | the business time zone; retention periods | its checks pass |
| 6 | `mendix-starter:scaffold-theme` | brand colours and fonts; building the layouts in Studio Pro (manual) | its checks pass |
| 6b | `mendix-starter:scaffold-security`, pages part | deleting the Administration module and `MyFirstModule` afterwards | the account and password pages exist on the project's own layouts; role home flows check for a required password change |
| 7 | `mendix-starter:scaffold-mirror` | approving the mirror's private repo | the mirror runs and renders the app's pages |
| 8 | `mendix-starter:scaffold-verification` | installing the Unit Testing module if the connection cannot | a first test runs through the remote API |
| 9 | `mendix-starter:scaffold-environments` | the Cloud environments and who gets alerts | the environment docs exist |
| 10 | the gates | nothing | the manual's gates section is present (written by step 1's template) |

## How to run it

- Run one step at a time. Before each, tell Josh in one line what it sets up and what it will
  need from him; ask everything a step needs in one message, with defaults.
- After each, record in `work/setup.md`: the step, passed / failed / partly done, and anything
  left for Josh. A failed check stops the sequence; say what failed and what fixes it.
- Steps that write to the app follow the gates' rules too: every write is checked, nothing is
  committed, and Josh commits from Studio Pro when he is ready.
- Studio Pro 11.15 saves writes as they land, so a half-finished step is on disk. Resume rather
  than restart; each step skill finds existing documents before creating.

## At the end

Report each step's result, the manual steps still open for Josh, and the add-ons available
later, each with what it needs:

- `mendix-starter:add-email`: when the app sends mail (welcome and set-password emails come with it).
- `mendix-starter:add-token-links`: people without accounts act on one record; needs add-email.
- `mendix-starter:add-sso`: single sign-on through the client's identity provider.
- `mendix-starter:release-runbook`: at the first release, then every release.
- `mendix-starter:design-options`: during any Gate 2 that involves a screen.
