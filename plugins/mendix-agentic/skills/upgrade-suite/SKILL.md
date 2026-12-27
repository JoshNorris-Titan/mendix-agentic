---
name: upgrade-suite
description: Move this project to the newest mendix-agentic release and show what it brings. Use when Josh says "upgrade the suite", "update mendix-agentic", "move this project to the new version", "/upgrade-suite", or answers yes after a session start said the project is behind. Never upgrade without being asked.
---

# Upgrade the suite

A project stays on the suite version it installed until it is upgraded here. The session start
says when a newer release is out, or that only the starter is behind; this is the one step that moves the project to it.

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
   newest release, and writes that version to `.claude/mendix-project.json` as `"suite"`. (With the
   starter installed, Claude Code lists the suite as `3.5.0-c8a6225ef04e`; that is 3.5.0, and 3.5.0 is what gets written. A starter
   that is behind is moved also when the suite is already on the newest release.) Before
   that, whatever the install's source (a test copy loading the suite from a folder included), it moves
   `.claude/settings.json` onto the suite's git ask rules: `git reset`, `checkout`, `restore`, `clean`,
   `stash` and `switch`, each as `Bash(git <cmd>:*)` and `PowerShell(git <cmd>:*)`. (They are the second line behind the yes Josh types for these commands.) It takes exactly those
   twelve out of `permissions.deny` (where 2.1.0 put them; no other deny entry is touched) and adds any
   missing to `permissions.ask`; everything else stays, and a second run changes nothing. Running it again
   is how a project picks up rules a newly loaded release brought (2.1.0's script, which upgrades a project
   to 2.2.0, doesn't move them); session start names any still missing or still denied.

3. **Finish:** tell Josh to run `/reload-plugins` (or start a new session) so the new version
   loads, and do anything the changelog says a project must do. Commit
   `.claude/mendix-project.json` (and `.claude/settings.json`, if the git ask rules were changed) as part
   of the workspace's normal commits.

4. **Check the settings file:** run the workspace doctor
   (`node "${CLAUDE_PLUGIN_ROOT}/skills/studio-pro-authoring/scripts/workspace-doctor.mjs"`). Its
   *git ask rules*
   section warns when any of the twelve is missing from `permissions.ask` or still in `permissions.deny`;
   run the upgrade again to fix it. Its *Claude Code trust* section (SPB-115) says whether Claude Code trusts the
   workspace and whether `trustWorkspace` opts it out. From the release with SPB-115, a throwaway or `*-proof` copy
   an earlier kickoff trusted warns there: it now opts out by default, and the suite never takes trust away. Either
   set `"trustWorkspace": true` in its settings, or take the trust out of `~/.claude.json` by hand as the warning
   says; the upgrade does neither.

A `REFUSED:` line (exit 2, from `--check` too) says what did and didn't change. Before any update has run, it means nothing
changed, except the git ask rules or the recorded version when the line says so (a test copy's refusal is then
the expected outcome). When the suite has moved it says that first, then what is wrong with the starter: its newest release couldn't be
read (the starter is then left as it is), or it didn't reach it; run the upgrade again. A plugin newer than its newest release is
left alone, never moved back. The other usual ones: the project loads the suite from a folder (a test copy, which follows the
repository and has nothing to upgrade), the suite isn't installed for this project, or GitHub
couldn't be reached, or `.claude/mendix-project.json` isn't valid JSON (fix the file; nothing ran). Reading GitHub is slow from here: a run usually takes one to two minutes and
can take several, so give it a long timeout and don't stop it early.
