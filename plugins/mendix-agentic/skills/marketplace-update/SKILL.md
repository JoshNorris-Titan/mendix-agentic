---
name: marketplace-update
description: See which Marketplace modules of the app are behind, and update one with the changes the project made inside it kept, its errors cleaned up, and nothing quietly lost. Use when Josh says "which modules are behind", "are our Marketplace modules up to date", "update the Administration module", "upgrade Atlas", "/marketplace-update", or when a ticket needs a newer module. Listing works on every Studio Pro; updating needs a Studio Pro it is proven on (11.17.0).
---

# Marketplace modules: what's behind, and updating one

`<mm>` below is `node "${CLAUDE_PLUGIN_ROOT}/skills/marketplace-update/scripts/marketplace.mjs"`, run in the workspace.
Every command ends in plain lines; `STOPPED` says why it didn't go on.

## Which are behind (any version, changes nothing)

`<mm> list`. Tell Josh in a short table: module, installed, newest that works on this app's Studio Pro. Name the
`UNKNOWN` ones and why. Stop there unless he asks for an update. On any Studio Pro but 11.17.0, the one the update is proven on, the list is all there is:
11.12.6 has no such update, and Mendix lists lost data for it on 11.12.3 to 11.12.6. On an older one, moving the app to
11.17.0 comes first; a newer one waits until the suite has proven the update there.

It uses Josh's one saved Mendix token (`portal-access`), else the Marketplace token stored before 3.1.0; with neither, the message says what he does. Never ask him to paste it
in the chat, and never print it.

## Updating one module

One module at a time, and each needs Josh's own yes. Never in a hands-off run.

1. **Plan:** `<mm> plan <Module>`. It changes nothing. It compares the app's module with the published version it came
   from, so it shows every change the project made inside it. Check that against `docs/marketplace-patches.md` where the
   project keeps one, and say so if the two disagree.
2. **Ask Josh, and stop.** In plain words: which module, from and to, what the project changed inside it and how each
   change is carried over, and what the publisher changed. For a document **both** sides changed he picks:
   - *keep ours*: the project's version stays, and the publisher's changes to that document are missed;
   - *take theirs*: the publisher's version comes in, and he redoes the project's change in Studio Pro afterwards (the
     connection can't change a Marketplace module).
3. **Update:** Studio Pro open on the app, everything committed. Tell Josh the mouse and keyboard are in use for a minute
   or two, then `<mm> update <Module> --keep A,B --take C`. It gives Studio Pro the two packages, resolves the conflicts,
   removes the spare one of any doubled module role, gives the app's user roles back what they lost with it, and checks.
   If it stops half way, look at why; the same command goes on from there. If it says rows couldn't be read, close and
   reopen the app first (the update stays open).
4. **Clean up** what the check lists, then `<mm> check` again:
   - `CE0463` (a widget's definition changed): `<mm> widgets`, which closes Studio Pro; open the app again with the
     session's launch command. The update stays open across that.
   - Errors in the project's own documents: fix them over the connection as usual.
   - Errors inside the module, or "was to stay as the project had it, but it is different now": only Josh can fix those, in
     Studio Pro. Give him the document and the reason. Studio Pro's update can bring back something the project had
     removed, or leave a moved document twice (both seen on Atlas_Core), without a word. If he would rather not, cancel.
   - `STORED DATA`: stop and cancel, unless Josh knows the publisher removed it on purpose.
   - `LOOK`: an entity's access rules changed. Show Josh what changed before the commit.
   - A problem Josh has seen and accepts: `finish ... --accept "<the name in brackets>"`. Only on his word, one by one.
5. **Let Josh try the module** in the running app before the commit. A clean check doesn't show how it behaves.
6. **Commit:** `<mm> finish --message "<key>: <Module> <from> to <to>"`. An ordinary commit is refused while an update is
   open; this one uses Studio Pro's update bar and stays on this machine. Push it as any commit (`version-control`).
   Commit `.claude/marketplace-versions.json` with the workspace: some publishers leave an old version label in the
   package, and that file keeps the real one. Update `docs/marketplace-patches.md` if the project has it.

**Can't be finished, or Josh says no:** `<mm> cancel`. It puts the app back to the commit from before and confirms it.
Do that rather than leave an update open. List what was in the way: document and reason.

## Why the check matters

A module update can end with **0 errors and people locked out**: on Administration 4.3.2 to 4.5.0, deleting the doubled
role took account management away from the app's Administrator role without a word. So `check` compares who holds which role, who may
open each document, and the stored id of every entity, attribute and association with before. Don't wave a `PROBLEM` line
through because the error count is 0.

What was tested, and what wasn't: `../studio-pro-authoring/reference/tested-limits.md`, *Marketplace module updates*.
