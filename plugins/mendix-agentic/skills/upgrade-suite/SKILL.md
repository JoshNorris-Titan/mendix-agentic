---
name: upgrade-suite
description: Move this project to the newest mendix-agentic release and show what it brings. Use when Josh says "upgrade the suite", "update mendix-agentic", "move this project to the new version", "/upgrade-suite", or answers yes after a session start said the project is behind. Never upgrade without being asked.
---

# Upgrade the suite

A project stays on the suite version it installed until it is upgraded here. The session start
says when a newer release is out; this is the one step that moves the project to it.

1. **See what it would do** (changes nothing):

   ```
   node "${CLAUDE_PLUGIN_ROOT}/skills/upgrade-suite/scripts/upgrade.mjs" --check --project "${CLAUDE_PROJECT_DIR}"
   ```

   It prints the installed version, the version recorded in `.claude/mendix-project.json`, the
   newest release, and what every release in between brings. Show Josh the "what it brings" part in
   plain words, including anything a release says a project must do.

2. **Upgrade**, once Josh has said yes:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/skills/upgrade-suite/scripts/upgrade.mjs" --project "${CLAUDE_PROJECT_DIR}"
   ```

   It refreshes the `mendix-agentic` marketplace, updates this project's install of
   `mendix-agentic` (and `mendix-starter`, if the project has it), checks the install is now the
   newest release, and writes that version to `.claude/mendix-project.json` as `"suite"`.

3. **Finish:** tell Josh to run `/reload-plugins` (or start a new session) so the new version
   loads, and do anything the changelog says a project must do. Commit
   `.claude/mendix-project.json` as part of the workspace's normal commits.

4. **The mirror's engine**, once the new version has loaded, if the project's mirror is managed by
   the suite (it has `.mendix-agentic/engine.json`). See first, then upgrade on Josh's yes:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/mirror/engine.mjs" status --workspace "${CLAUDE_PROJECT_DIR}"
   node "${CLAUDE_PLUGIN_ROOT}/mirror/engine.mjs" upgrade --workspace "${CLAUDE_PROJECT_DIR}"
   ```

   It replaces only the suite's engine files and never the project's screens, data, look, overrides
   or baselines. A `REFUSED:` lists engine files the project changed; nothing was written. Each
   change goes to the suite or into the project's own files, as Josh decides; only then
   `--take-suite <path>` for it. After the upgrade, in the mirror: `npm install` if it says
   `package.json changed` (else `npm ci`), then `npm run sync`,
   `npm test`, `npm run typecheck`. The mirror is its own repo: committing it asks Josh.

   A mirror the suite has never managed (`not managed yet`) is brought under it the same way. The
   first run lists every engine file that differs from the suite's, for Josh to decide one by one.

A `REFUSED:` line says what did and didn't change. Before any update has run, it means nothing
changed. The usual ones: the project loads the suite from a folder (a test copy, which follows the
repository and has nothing to upgrade), the suite isn't installed for this project, or GitHub
couldn't be reached, or `.claude/mendix-project.json` isn't valid JSON (fix the file; nothing ran). Reading GitHub is slow from here: a run usually takes one to two minutes and
can take several, so give it a long timeout and don't stop it early.
