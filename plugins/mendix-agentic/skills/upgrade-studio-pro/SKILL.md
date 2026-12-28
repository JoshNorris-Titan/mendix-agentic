---
name: upgrade-studio-pro
description: Move the app to a newer Studio Pro on a branch of its own - first a readiness report from a trial on a throwaway copy, then the conversion, the widgets and modules it needs, the errors Claude can fix, and one page with what still needs a person. Use when Josh says "upgrade Titan Time to 11.17", "move this app to the new Studio Pro", "are we ready for 11.17", "what would upgrading Mendix break", "/upgrade-studio-pro"; also when he wants Studio Pro's generated Java and JavaScript files brought up to date ("commit the files Studio Pro keeps rewriting"). Not for the suite itself (that is upgrade-suite).
---

# Moving the app to a newer Studio Pro

`<up>` below is `node "${CLAUDE_PLUGIN_ROOT}/skills/upgrade-studio-pro/scripts/upgrade.mjs"`, run in the workspace. `<mm>` is
the `marketplace-update` skill's `marketplace.mjs`. Every command ends in plain lines; `STOPPED` says why it didn't go on.
From Mendix 11 only: 9 and 10 are untried.

## 1. Is it ready? (changes nothing)

`<up> ready --to <version>`. One to four minutes: it converts a throwaway copy with the new version's `mx` and compares the
errors, so the report is what will happen, not a guess. Tell Josh in plain words:

- how many new errors, in which parts, and what probably mends each group (often one Marketplace module that is behind);
- which modules are behind on that version, what is newly deprecated, the Java version, and every `KNOW` line. If it says
  the suite isn't proven on that version, say that first;
- the `KNOW` line about other branches: the conversion can write most model files anew, so wanted work is merged before it;
- a `KNOW` line about long paths: from 11.18 Studio Pro takes shorter ones. The app moves to a shorter folder first;
- `NOT YET` lines: what has to be settled before.

**Stop there.** Going on needs his yes. Say what it means for the team: everybody on the branch needs the new Studio Pro,
a model saved by it can't be opened in the old one, and the main line stays as it is until he merges. The new branch's name
goes to the server at the old commit (Studio Pro can't open an app on a branch the server doesn't have); nothing converted does.

## 2. Convert (after his yes; never in a hands-off run)

1. Close Studio Pro. If the app runs locally with data worth keeping, back that database up: running the app on the new
   version moves the database up too, and there is no way back for it.
2. `<up> convert`. It converts, updates the widgets if they need it and commits in a copy beside the app. Only when that worked
   does it switch the app to the branch `upgrade/studio-pro-<version>` and set `studioProVersion`; a failure before that
   leaves the app untouched. Only the branch's name goes to the server. Nobody works on the app meanwhile: a change stops it.
3. Open the app with the session's launch command. It warns that the checkout isn't on `main`; that is right here.
4. `<up> opened`: commits the files the new Studio Pro refreshes by itself on the first opening. Skip it and the next module
   update refuses, because the checkout isn't clean. Its `OFFER` line is part 5: ask Josh before the app is first run.

## 3. Clean up, then `<up> check` after each step

- **Errors in a Marketplace module:** update that module with `marketplace-update` (its own plan, and Josh's answer for each
  document both sides changed). Only the modules that have errors; the others can wait for a day of their own.
- **Errors in the project's own part:** fix them over the connection, as usual. The connection may differ from the old
  version's: read `../studio-pro-authoring/reference/tested-limits.md` for this one before the first write.
- **What Claude can't fix:** write down the document and the reason for the page.
- **Run it:** `studio-pro-authoring/scripts/app-run.mjs --restart` (or as `qa-tester` step 1 says). An app with no errors can still fail
  to start, so the upgrade isn't done until it has answered. Sign in as each kind of user and look at the screens the
  changed modules touch.
- `workspace-doctor.mjs` in the workspace: the settings, the port and the connection agree again.

## 4. One page for Josh

Write what happened to a JSON file: `{ "ran": "<what the local run showed>", "fixed": [{ "what", "how" }],
"person": [{ "where", "what" }], "screens": [{ "name", "why" }] }`. Then `<up> page --notes <file>` (`--out <file>` to put it
where Josh's pages go). It adds the errors that are left and what Mendix is phasing out by itself. Give it to him and stop: pushing the
branch, merging it, and moving the cloud environments and their Java are his.

**Finished:** once he has merged it, or says he is done with it here, `<up> done`. Until then the project counts as in the
middle of an upgrade, and `ready` refuses.

**Giving up:** close Studio Pro, `<up> back`. It only switches the branch and the version setting: uncommitted work stops it,
and so does an upgrade that is already merged. The upgrade's branch is kept. It also clears up a conversion that a power loss
or a closed window cut off; if it says files are in git's stash, look there for work of his before anything else. A database the app was run on stays moved up (step 2.1).

## 5. Bring the generated files up to date (only if Josh wants it)

The first start of the app in a newly opened Studio Pro writes the Java and JavaScript action files it generates again, where
the committed ones are out of date: often dozens, in Marketplace modules, and more after an upgrade. Nothing is wrong with
leaving them. They then turn up among other changes, and one commit of their own ends that. **Offer it, never just do it:**
after an upgrade, or when such files keep showing up in a project. `<gen>` is
`node "${CLAUDE_PLUGIN_ROOT}/skills/upgrade-studio-pro/scripts/generated-files.mjs"`, run in the workspace:

1. No changes in the checkout, and the app opened anew in Studio Pro: only its first start since then writes them.
2. `<gen> look`, start the app (as in part 3), and change nothing until it answers.
3. `<gen> commit`, on the same branch. It commits only files in which nothing changed but what Studio Pro is known to change, and
   nothing else, on this machine. Tell Josh the count, and every `LEFT` line with its reason: code or a comment outside the marks
   would be lost, something in it is staged, or it can be somebody's edit. He decides: move the code between the marks, commit it
   himself, or put the file back once Studio Pro is closed.
   Give him the `GONE` lines too: lines of the documentation above a JavaScript action's function, which Studio Pro replaced by the
   model's. Those files are committed, because its own old text and a line somebody wrote there look the same (`@param` and
   `@returns` lines aren't named). One worth keeping goes into the action's documentation in Studio Pro. `ALSO`: a git hook put more in
   the commit; say what. An app in a folder inside its checkout isn't handled, and it says so.

What was tested: `../studio-pro-authoring/reference/tested-limits.md`, *Moving an app to a newer Studio Pro*.
