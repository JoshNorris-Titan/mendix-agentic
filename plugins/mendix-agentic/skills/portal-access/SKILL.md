---
name: portal-access
description: What Claude can do in the Mendix Portal for this project with Josh's one saved token - tries every listed read and says in plain words what works, what Mendix refuses and what can't be checked - and keeps that token, encrypted, for every project on the machine. Also holds the rules every Mendix Portal change follows. Use when Josh says "/portal-access", "what can you do in the Portal", "check my Mendix token", "store my Mendix token", "replace the token", or when a cloud skill prints NO-TOKEN; read it before any change in the Mendix Portal.
---

# Portal access

One token, one connection. Josh's personal access token is kept encrypted for his Windows user and every suite skill on
the machine uses it. Everything goes through `lib/portal.mjs` (this skill) or the read-only `lib/mendix-cloud.mjs`
(`check-logs`, `release-runbook`, `deployment-summary`, `cloud-dev-proof`).

**What it can change so far:** building and deploying (`cloud-deploy`), backups: make, download, restore, delete, and emptying an environment (`cloud-backups`), settings, start and stop, scaling, tags and webhooks (`cloud-environment`),
the project itself: its team, permissions, technical contact, making a project and deleting one (`portal-project`), and app feedback and the Mendix board (`feedback-and-stories`). Anything else in the Portal is still Josh's to do there.

`<portal>` below is `node "${CLAUDE_PLUGIN_ROOT}/skills/portal-access/scripts/portal.mjs"`, run from the workspace.

## What can be done here

```
<portal> access
```

It tries every listed read on this project's app and prints what works, what Mendix refuses, Josh's rights per
environment and what looking can't show. Give Josh its answer in that order, short; never call something unknown a yes.
Whether the token may make changes is never visible by looking: he sees it on the token's own page.
`reference/scopes.md` lists what to tick there.

`<portal> actions` prints the fixed list; `<portal> read <action> [--env <Name>]` reads one, with values that may be
secret hidden. The team and an environment's permissions are read whole, over every page; when `more` is in the answer it isn't everyone, so say that. The company's Catalog, project categories and audit log are in `company-lookup`: lookups only. Something that isn't on the list isn't done another way: say it isn't supported yet.

## The token

- `<portal> token status`: where it is kept. It never prints the token.
- **Storing or replacing it:** Josh makes it at https://user-settings.mendix.com > Developer Settings > Personal Access
  Tokens and saves it in a text file; then `<portal> token store "<file>"`. A machine that still has it only in the Windows setting:
  `<portal> token store --from-setting`. Never ask him to paste it in the chat, never print it, never put it in a command.
- **Readable copies:** `<portal> token tidy` deletes the text files in `~\.mendix` that hold the same token.
  `token tidy --setting` also deletes the Windows setting `MENDIX_PAT`: only once every project on the machine is on suite
  3.1.0 or later, since older ones read it, and once Josh has agreed.
- The token works on every app Josh can open and doesn't expire. The lock below stops mistakes; it isn't a wall.

## Rules for every change

Every skill that changes the Portal follows these; `lib/portal.mjs` and `hooks/guard-portal.mjs` enforce the first six.

1. **Only this project's app**, the one its checkout's repository belongs to. A proof copy can look, never change. The one look beyond it is finding the number of a person he named (`portal-project`). Making a new project touches no app: it runs from a suite workspace, or from the new app's own empty folder.
2. **Only what is on the list.** No other way in: no `curl`, no script of your own, no hosted Mendix MCP server.
3. **Show, then do.** `<portal> plan <action> ...` prints the exact change and a code. Tell Josh what it says. `<portal> run <code>`,
   as a command on its own, makes exactly that. A plan works once and lasts two hours.
4. **He asked for it, in his own words.** His request is the yes: don't ask for another, and never have him type a code. For every change to
   Production or the whole company, one that destroys data and one to people's access, the plan says so, and the command names a few
   of the words he asked with, exactly as he wrote them: `<portal> run <code> --asked "deploy the latest package to Production"` (leave out quotes, `$` and
   backticks: pick a part without them). Say in one line what goes where, and run it. Ask first only when it isn't clear which build, backup, person or
   environment he means, or when the plan shows something he can't have known; a normal answer is enough, and is then the words.
   The guard looks them up in this session. Only use words that really ask for this change: never ones that merely fit, and never write his words
   yourself or have a timer, another session or an agent send them. One message starts it once: when it went wrong, tell him and ask before trying again.
   A suggestion he accepted doesn't count (one stray key press does that): ask him for a few words of his own.
   Other changes run without `--asked`, but only when he asked for them too.
5. **What can't be undone waits for his plain yes,** also when he asked for it: deleting a project, a backup, a webhook or a setting's value, emptying an
   environment, and changing his own access. Run it once: it is refused and shown to him. Tell him what will be lost, ask, and end your turn. After his yes run the same command again. A question or a
   condition isn't a yes: answer it, then run it again to ask anew. If he says no, don't plan it again.
6. **A hands-off run and a subagent only look.**
7. **Look afterwards.** `run` reads the result back. `NOT CONFIRMED` or "may or may not have happened" is reported as that, and
   you look before anything is tried again. Changes are noted in `.claude/state/portal/changes.jsonl`;
   `<portal> last` shows how far the newest one got.

## Checks

Report as **passed**, **failed** or **not run**: a token was found (not `NO-TOKEN`); the app is the project's own (no
`REFUSED`); the environments were listed.
