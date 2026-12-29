# Changelog

## 3.9.0 (2026-12-29)

**What a project must do:** nothing beyond the update and a new session. Backups need a token that may make changes and the "manage backups" right on the environment (`portal-access` shows the rights).

**Not tried on a real Mendix environment:** no change has been made through the new way yet, and backups (make, download, restore, delete, empty) were tried only against a pretend Mendix.

**Josh asking is the yes: no more codes to type (SPB-298)**
- "Deploy the latest package to Production" is enough. Claude shows what goes where and does it; so do restores, access changes and the rest of the Portal. It asks when it isn't clear what he means, and when his message has a no, a condition or another moment in it (such as "if", "when", "after" or "tonight"), also when that was about something else ("stop the app in Production" costs one question).
- What can't be undone (deleting a project, a backup, a webhook or a setting's value, emptying an environment, changing Josh's own access), a git command that throws away work, and writing to an unproven checkout
  are shown first and take a plain yes. One yes covers one of them, unless he says both, all or them ("yes to both").
- It works from the desktop app too, and for messages sent while Claude is working.
- For Production, the whole company, people's access and anything that destroys data, still refused: a change he sent no words for in that session, words he only pasted, a suggestion accepted with one key press, a message a program or another agent sent, and anything from a hands-off run or a subagent, on any environment. Whether his words really ask for this change is Claude's to judge.
- The hook that read the codes (`portal-yes.mjs`) is gone. A session that was open during the update keeps the old way until it is restarted.

**New: `cloud-backups` (SPB-267)**
- List, make, download, restore and delete backups, and empty an environment, when Josh asks.
- **A restore goes when Josh asks for it; an emptying and a delete wait for his plain yes,** on every environment. A restore or emptying first makes a fresh backup of that environment; if it doesn't finish, nothing is touched.
- **Production's data in another environment** is said plainly, and the app there stays stopped until Josh says otherwise, since its scheduled jobs could reach real people.
  The release runbook's "never restore a production backup elsewhere" is now "only when Josh asks for it himself"; a project's own ban still wins.
- Downloads go to `Mendix backups\<app>` in the Windows user folder, never into a repository. A Production download needs Josh's own words each time.
- A restore of `latest` never picks the copy made right before an earlier restore or emptying. Of two restores or emptyings at once on one environment from one workspace, the later one stops; from two workspaces or computers they don't see each other.
- A restore, a wipe and a delete are each sent once. When it isn't known how one ended, the app stays stopped and nothing more is done.

**Changed**
- An environment that was given Production's data by a restore the suite made now needs Josh's own words for anything that can start its scheduled jobs: a deploy, a start, a restart, a scaling and turning an event on (SPB-285). A restore made in the Portal, or from another workspace or computer, isn't seen.
- `cloud-backups`: a restore and emptying go by the environment itself too, so a running app is always stopped first and a stopped one isn't started afterwards.

## 3.8.0 (2026-12-28)

**What a project must do:** nothing beyond the update and a new session. Restart every session open in the same workspace, so that all of them change the list of documents that owe an error check one at a time. Except where one of these fits:
- **A project script that reads `.claude/state/ledger.json`:** count the `ledger-late-*.json` files beside it too, and take `lastBlock` as an object, not text.
- **A project rule that asks for a snapshot before every `ped_update_document` on a page:** it can go, except for a change of roles.

**Commits behind an unsaved document (SPB-328)**
- **Fixed:** a commit over Studio Pro's connection no longer times out after 30 s because a suite script changed a document that was open there (11.15.0 to 11.18.0; tried on 11.15.0 and 11.17.0). Before the commit, open documents the suite changed are saved, and the answer names them. An edit of your own in one of those documents is saved with it, and the answer says so.
- If Studio Pro also has unsaved work the suite didn't make, nothing is saved, and the commit is refused with every such document named. If Studio Pro shows an error there, the commit is stopped with its text. It is also refused when the computer was too slow for this, or a window may still be open in Studio Pro, and the answer says which.
- With a changed document open in a tab, the commit takes about half a minute longer, up to about four minutes on a very busy computer. Studio Pro's Commit window opens and is cancelled meanwhile. Don't interrupt it.
- Not covered: when Studio Pro can't be looked at (a locked screen, another window open), the commit goes ahead as before and the answer says so. When none of the changed documents is open in a tab, your own unsaved document can still hold a commit for 30 s, as before. Nothing is saved, and the answer names it. On a fully loaded computer a commit can also take longer than Studio Pro's 30 s to answer; git is read afterwards, as before.

**Page settings and titles (SPB-317, SPB-318)**
- **Pages changed with `ped_update_document` are watched like any other page write**: kept before, compared after, put back by `page-guard.mjs revert`, and in `role-visibility.mjs check`. That covers the address, roles, class, pop-up size, name and title. On a page with a Data grid 2 the put-back can strip column styling; `revert` says so. A changed path that isn't compared is named. A snapshot before such a write is no longer needed, except for a change of roles, which can affect buttons on other pages. It adds about 2 s to each such write on a page; a `pg_patch_page` up to 11.16 takes about 1 s longer than before.
- **A page title keeps its languages.** A write that would drop one is refused with the languages named, a script's on 11.17 and 11.18 too. One taken out on purpose, by its number or id, is named. When it can't be told whether a script changed a language of the title, Claude is told to look at the title afterwards.
- **Up to 11.15, any `pg_patch_page` leaves the page's title in `en_US` only**, even one that changes something else (seen on 11.12.6 and 11.15.0). Claude is told before it, and the check after it prints the calls that put the other languages back, keeping any new words. A title that isn't plain text is refused there, on a new page too. Titles that lost a language before this release are not found or repaired.
- A put-back that `revert` printed passes these checks for an hour, sent exactly as printed; after that, run `revert` again. Calls sent from a shell with `mcp-call.mjs` pass no checks.

**The list of documents that owe an error check (SPB-323, SPB-329)**
- Several hooks writing it at once no longer lose entries. A write made while another program holds the list is kept beside it, and everything that reads the list counts it. If even that fails, Claude is told that the whole app owes a check.
- When several subagents wrote the same document, each is stopped once for a clean check of it, then warned.
- A clean check clears a write only when it was asked for after the write went out and came back. A write still held by the checks before it, or still on its way, stays on the list, and Claude is told to check again. One that timed out, or was stopped or declined at the permission prompt, counts as on its way for 20 s after that; one whose return was never noted, for 50 s. One that a hook refused holds nothing up.
- The hook after an error check ends in time on a busy computer, also with many documents on the list. Before, it could go over its 30 s, and its answer was lost.

**Starting and stopping the app (SPB-324, SPB-325)**
- Studio Pro's debugger error box ("An error occurred while communicating with the debugger") is closed by `run-app.ps1`, `close-app.ps1`, `commit.mjs` and `revive.mjs`, and they say so. No other Error box is touched, and `revive.mjs --no-force` only names it. It didn't come up in the live tries on 11.17.0, so closing it was tried on stand-ins only.
- A stop that another window gets in the way of, or that runs out of time, says whether the app stopped, or that it isn't known.
- Copies in `session-starts/` and `session-set-aside/`, and old entries of `session-starts.json`, are removed 90 days after they were last kept, at the next recorded start of the app. Nothing goes that an unfinished ticket (parked, stopped and abandoned ones included) or an uncommitted change may need. A damaged file keeps everything, and a note names it.

**Studio Pro's settings (SPB-333).** `set-mcp-port.mjs` and `set-run-config.mjs` wait up to 10 s while another program writes Studio Pro's settings. After that they say what holds them up and change nothing. The backup they make is complete also when Studio Pro is open.

**Docs**
- Claude making a Java action is now proven on 11.16.0 and 11.17.1 too, and `read-unit.mjs --ids` gives the full id a type parameter needs (SPB-316).
- A push that a hook on the server refuses can still reach a remote in a local folder on 11.17.0: Studio Pro's own git library then writes it without running the hook. The suite asks the remote, so its answer is right. A server over the network wasn't tried (SPB-327).

## 3.7.0 (2026-12-28)

**What a project must do:** nothing beyond the update and a new session, except where one of these fits:
- **Session start names another connection:** if it is one to Studio Pro, remove it or rename it to `mendix`. The suite watches only the one named `mendix`.
- **A project script that commits or pushes with `mcp-call.mjs`:** it refuses `vc_commit` and `vc_push` now (exit 2, or 1 from the hands-off copy). A script can't call `vc.mjs` instead, since that needs the go-ahead a hook gives Claude's own command: take the step out and have Claude commit and push. Hands-off runs use `commit.mjs`.
- **On 11.15.0, 11.16.0 or 11.16.1, a project rule that commits need the Commit window or an unlocked screen:** update it. That now holds only for a commit that has to combine with a colleague's work, and when the errors, or whose Studio Pro answers, can't be told.
- **A project rule or script that sets a time limit:** give `vc.mjs commit` 10 minutes. The wait for the model's files and the check for errors now come before it.
- **A project script or rule that looks for the plan heading "What Josh approved":** it is "Summary and acceptance criteria" now. Older plans still work.

**The suite acts only in this app's own Studio Pro (SPB-300, SPB-304)**
- **Fixed, on 11.17.0 and later:** when another app's Studio Pro held the project's port, `vc.mjs` and `commit.mjs` could commit and push that app's work. Right before each commit and push, the scripts and Claude's own calls now prove whose Studio Pro answers. Another app's is refused and named. When it can't be proven, the scripts use the Commit window, and Claude's own call is pointed to `vc.mjs`.
- Every other call Claude makes over the connection is checked too, reads included, so a session no longer reads from the wrong app without knowing. Another app's is refused, saying which Studio Pro has the port and where this app's own one answers. When it can't be told, the call goes on with a note, at most once a minute. A proven answer is kept for a minute, or up to 10 where Windows is slow. A second checkout inside the workspace works too.
- `app-run.mjs` refuses another app's Studio Pro (`ANOTHER APP:`, exit 2).

**Commits and pushes with no window on 11.15.0, 11.16.0 and 11.16.1 too (SPB-300, SPB-305)**
- They go through Studio Pro over the connection, as on 11.17.0 and later. Studio Pro commits over errors that way without a word, so on all six versions the suite checks the app for errors first and refuses the commit when there are any. That adds from a few seconds to about a minute to a commit, on 11.17.0 and later too.
- When the errors can't be told, `vc.mjs` uses the Commit window, which needs an unlocked screen. Claude's own call is refused and says to try again in a minute, or to use `vc.mjs`.
- A private constant without a value no longer stops a commit on 11.15.0, 11.16.0 and 11.16.1: it is named, and the commit goes ahead.
- When Studio Pro doesn't answer, a commit or push call can take several minutes: up to 2 of checks before it, and up to 5½ of looking after it. Don't interrupt it.
- The suite says to commit again only when no commit can be coming: Studio Pro refused in its own words, the call never reached it, or the suite answered its question Cancel. After any other timeout, broken connection or answer it doesn't know, it looks in git, says whether the commit exists and is on the server, and says not to commit again.
- The first commit from a new clone can outlast Studio Pro's 30 s: check git, then push; never commit again.
- The unsaved-changes question and the "could not be sent" box are named and closed. One that was open before the step is left. If you open that same question yourself while a commit or push is running, and that step gets no answer in time, yours is answered Cancel too.
- Ignore lines Studio Pro adds to `.gitignore` for a refused commit are removed once no commit can be coming. Otherwise they stay and that is said, as is a `.gitignore` it makes where there was none.

**A commit that must combine with a colleague's work (SPB-312)**
- One whose rebase or merge never begins (seen once, on 11.18.0) is pulled and pushed through Studio Pro after 20 s, instead of a five-minute wait. One that only begins late is followed to its push. If the branch, commits or files changed meanwhile, nothing more is pulled or pushed, and it says what is where. The merge route was tried on stand-ins only.

**Studio Pro's own boxes (SPB-306, SPB-315)**
- A Sign In box that a commit or push over the connection brings up is cancelled within seconds, nothing entered, and the answer says so. It waits for you when the suite couldn't look for a box first, or when Claude Code asked for permission first. After a call that was interrupted or blocked, a box that comes up is still cancelled for up to 40 s, your own too. Signing in once per Studio Pro version with "Keep me signed in" still stops the boxes. Tried live on 11.17.0 and 11.18.0 against test servers on this machine only: on the Mendix server with no saved sign-in the step may fail, and git is read afterwards either way (SPB-320).
- The Crash Report box is closed unsent when the suite opens or closes the app, also when the open itself fails. A save names it and leaves it. No real one has turned up since, so this was tried on stand-ins only.
- `save-app.ps1` gives the command that names and clears a document Studio Pro still counts as unsaved.

**Generated action files (SPB-307, SPB-310, SPB-314)**
- `start.mjs` and `merge.mjs` no longer stop on action files rewritten when `run-app.ps1` or `app-run.mjs` started the app in your own session: they put them back and keep copies. With Studio Pro open, `start.mjs` can leave them where they are, and the ticket's commit then leaves them out. Files from a start you pressed in Studio Pro yourself still stop them. They do this only when nothing of the file is staged and it changed only in ways Studio Pro is known to change it. Any other change still stops them. If `merge.mjs` put files back, its last message says to close and reopen Studio Pro before starting the app. On an app with its whole model in one file (MPR v1), `start.mjs` asks you to close Studio Pro first when it is open.
- A hands-off run now leaves a rewritten file out of its commit only by that rule, except that a comment the start dropped doesn't put the file in the commit. A file that a model change needs, or that somebody edited while the app started, is committed and named. Still committed whole, on purpose: every such file on MPR v1, files from a start nobody recorded, and your own commits.
- After a Studio Pro upgrade, Claude offers to commit the action files Studio Pro wrote anew, in a commit of their own. Only files that pass that rule and lost no code or other comment go in; the others are left and named. The documentation above a JavaScript action's function is replaced by the model's: every line lost there is named, except `@param` and `@returns` lines. Anything a git hook adds to the commit is named too. An app in a folder inside its checkout isn't handled, and it says so.

**Around a model change (SPB-308, SPB-309, SPB-311)**
- The wait before a commit, merge or `mx check` covers every write a session sent over the connection and that is still on its way to disk. After 60 s in all it says so and the step goes on. With none under way it is as fast as before; right after one it can take up to 20 s.
- On 11.15.0 and 11.17.0 a translation job (`batch_translate`, `reset_translations`), or a job the suite doesn't know, now counts as a change to the app, as on every other version: it gets a restore point, and the session owes a whole-app check.
- When another program holds the list of documents that still owe an error check, it is no longer taken for empty and written back empty: the documents stay owed, and Claude is told the list couldn't be read. A damaged list is kept aside, and the whole app then owes a check.
- The check after a write always ends inside its hook's time, and refused reads no longer push refused writes out of the suite's record.
- The pre-commit check reports changes that are only in the `.mpr`, such as a document moved to another folder. `gate-result.mjs code-reviewer green` counts those too, and is red when its own save made one (3.6.0 went by the other files only). The launcher's port check also sees a program listening on IPv6 only.

**What Claude can do per version (SPB-308)**
- On 11.16.0 and 11.16.1 Claude makes and changes layouts itself; the scaffold page is for 11.12 to 11.15. The calls that worked are in the `mendix-layouts` skill (`reference/full-layout-11.16.md`).
- On 11.16.1, 11.17.0 and 11.18.0 it can make a Java action with parameters and a return type, code it and compile it. The app has to be started once before the `.java` file exists.
- Up to 11.16.1, a small change to a page with a Data grid 2 goes through `ped_update_document`, which keeps the grid's styling (run on 11.12.2, 11.12.6, 11.15.0 and 11.16.1). Change a title at its own text: setting the whole title drops its other languages (SPB-318). The page guard and `role-visibility.mjs check` don't see such a change: take a snapshot before and compare after (SPB-317).
- When Studio Pro offers no Convert, as for an imported Marketplace module on 11.18.0, the message says what was seen and names the setting (*Imported module*). With it off, Convert worked both ways. Whether to turn it off is your choice, since an update of the module replaces what is changed in it.

**Studio Pro upgrades and versions (SPB-310)**
- The check before an upgrade warns when the path of the app's folder or its `.mpr` is too long for the new version.
- The client-certificate warning is gone from 11.17 and 11.18, where Mendix withdrew it, and shows for 11.12.5 and 11.15.0.
- Session start says when only the starter is behind.

**Hands-off approvals (SPB-307).** The approval page, the run's log and its record say when a plan was approved, and that who pressed Approve isn't known.

**Fixed:** a small state file that several hooks write at once is waited for up to 2 s, not half a second, within the hooks' own time limit, and files left by a stopped write are cleaned up. screen-demo's OLD LIBRARY note sees version folders with a suffix (SPB-311).

## 3.6.0 (2026-12-25)

**What a project must do:** nothing beyond the update and a new session, except where one of these fits:
- **An app with the starter:** the upgrade to this release still runs the old script, so it answers `REFUSED: ... installed at <version>-<letters and digits>` one last time, though the suite has moved. Run `/reload-plugins`, then the upgrade once more. That second run moves the starter: run `/reload-plugins` again and commit `.claude/mendix-project.json`.
- **Before moving an app to a newer Studio Pro:** merge the branches you still want first. The move can write most of the model anew, and other branches then clash with it.
- **Each Windows user needs a saved git sign-in for the Mendix server.** Commit, push, pull, switch and branch no longer let git open a sign-in window half way. If one says the sign-in is missing or expired, run `git fetch` in the app's folder in a terminal of your own, sign in, then run the step again.
- **A project rule that starts the app with `mendix_app` in a hands-off run** has to use `run-app.ps1` or `app-run.mjs`.
- **A project script that reads `check-all.mjs`'s saved state:** it is in `.claude/state/last-check.json` now, no longer in `last-check-id` or the ledger.
- **A project script that reads the exit code of `check-all.mjs` or `access-rules.mjs check`:** a clean answer that can't be confirmed yet is now `UNKNOWN` (`NOT CHECKED YET`, exit 3), and errors only `mx check` finds give exit 1. Both used to be exit 0. Do what the line says and run it again.
- **A project rule or script that sets a time limit:** give `close-app.ps1` and `commit.mjs` 10 minutes, `gate-result.mjs code-reviewer green` 300 s, and `revive.mjs` more than 48 minutes (52 with `--model-service`, and about 5 more in a hands-off run).

**Every Studio Pro release from 11.12.2 to 11.18.0 is supported, 16 in all (SPB-257, SPB-258, SPB-259, SPB-260, SPB-261)**
- New: 11.12.3, 11.12.4, 11.12.5, 11.12.7, 11.12.8, 11.12.9, 11.13.0, 11.14.0, 11.16.0, 11.16.1, 11.17.1 and 11.18.0, each by its own run on a test app; 11.18.0 also on a copy of a real project moved from 11.15.0. The suite knows how each one saves, checks errors, takes access rules and takes a new microflow. `tested-limits.md` has the table.
- On 11.12.2, 11.12.3, 11.12.4, 11.13.0 and 11.14.0 a change isn't on disk until it is saved; the suite says so after each write and saves it.
- Hands-off runs work on all 16 (SPB-261), 11.15.0 included, where they used to be refused. Each was shown by one small ticket on a test app: a flow and its unit test, committed through git. A project still switches them on itself.
- Two apps can be open side by side on all 16. On 11.17.0, 11.17.1 and 11.18.0 commits and pushes go over the connection with no window; on 11.18.0 such a commit went through with an error in the app, where the Commit window would have stopped it (not tried on the other two), so check for errors first. On 11.17.1 and 11.18.0 the second Studio Pro can show a Crash Report box, and can't be closed until someone closes that.
- On 11.12.3 and 11.13.0 an access rule is changed by retiring the old one, and a retrieve's range is set in Studio Pro. On 11.16.0 and 11.16.1 Claude can make a plain new Java action, and compile it once the app has been built and isn't running; one with parameters or a return type, and changing one, weren't tried. On 11.18.0 nanoflows and rules are made over the connection, with no Convert step.
- The Marketplace update that keeps a project's changes is still proven on 11.17.0 only.

**Hands-off runs**
- Files Studio Pro writes again by itself as the app starts (generated Java and JavaScript actions) stay out of a ticket's commit (SPB-299). `commit.mjs` puts back the ones only a start changed, keeps a copy and names them (`SET ASIDE`). Not in an app with its whole model in one file, nor when the app was started by hand: there they are committed whole, with a note. A file the ticket changed is always committed whole, and text a start dropped from it is named. After a failed push, run `commit.mjs` again.
- `gate-result.mjs code-reviewer green` saves the app first when Studio Pro has it open (SPB-301). If that can't be done, the result is green with a note, or red when a window the save opened may still be open: close it with Cancel and run the command again. If it writes any file besides the `.mpr` (in an app with everything in its `.mpr`: any change), the result is red and names the files, since nobody reviewed them. Give the command 300 s.
- In such a run `mendix_app` directly may only ask for status or stop.
- Parking a ticket keeps its commits too, and prints the command that brings them back.
- Copies of files set aside or parked are in the run's `tickets` state folder, and parked commits are under `refs/mendix-agentic/parked/`. Nothing removes them by itself.

**Unsaved documents (SPB-301)**
- **Each of these saves your own unsaved edits too:** starting the app with the suite's scripts, `save-app.ps1 -ForCommit`, a green reviewer result, and a close by a hands-off run or `revive.mjs`.
- A document open in Studio Pro and changed by a suite script can be cleared with one command, where it used to block every commit. Studio Pro goes on counting it as unsaved, with Save All greyed out. `save-app.ps1 -ForCommit` clears that: it answers the commit's own question Save and continue, checks that the app's file changed, and cancels the commit. Refusals that say UNSAVED give that command.
- It takes back the ignore lines Studio Pro adds to `.gitignore` as that window opens. A commit through Studio Pro's own window still takes them along.
- Starting the app with `app-run.mjs` or `run-app.ps1` answers the same question Save and continue and names the documents. A question that was already open is left alone, and the app isn't started.
- Parking a ticket keeps a copy of every changed file it takes away.

**Commit, pull and push (SPB-294)**
- A commit that has to combine with a colleague's work says within seconds what Studio Pro did, or within a few minutes when it tries the push again itself. If "Rebase complete" closes without pushing, the suite pushes with Studio Pro's own Push, never forced.
- "Not pushed" is only said when the server confirms it. A slow server is waited for and asked twice; no answer is never reported as "the server moved".
- A commit exits 0 only when git proves it was made, is on the server and left no file behind, and no window was seen left open. When Studio Pro can't be looked at, or a file changed again since, it says so in a note.
- When the server refuses a push, Studio Pro's box about it stays open after `vc.mjs`: press Close.
- When the Mendix server can't be reached, the message also names a missing or expired git sign-in, or only the real cause when git says which it is. A merge step refused over unsaved changes gives the command that saves them.
- Creating a branch can no longer move one that already exists on a slow server.
- **Fixed:** a changed `CLAUDE.md` or `.claude` file could slip into a commit when it was the first changed file git listed.

**A clean error check soon after Studio Pro opens is no longer taken at its word (SPB-293).** Its checker can say "no errors" before it has looked. Until it is shown to keep up, a clean answer is compared with `mx check` on the saved app: about 12 to 37 s per change at first, then up to 3 s after a write. An answer that comes back `NOT CHECKED YET` clears nothing: run the same check again (save first where changes don't save themselves). A repeated answer is called stale only when something was written since.

**Turning a microflow into a nanoflow, and back**
- Works on 11.16 to 11.18, but not for the flows tried in an imported Marketplace module on 11.18.0; it used to stop with "no App Explorer rows" (SPB-292). The flow is found by its own id, so one of the same name is never converted.
- Another window coming in front is coped with, three tries in all; one of Studio Pro's own windows stops it at once. Leave the machine alone while a convert runs.
- Avoid log steps in such a flow: on 11.18.0 the log node name is lost and has to be set again.

**Pages changed by a script on 11.17 and 11.18** are kept and compared, their own settings included, and `page-guard.mjs revert` gives what to send to put one back. Layouts and snippets aren't kept, and a page update or delete wrapped in a `let` is refused. So is a script whose page can't be told, and one that deletes a page that couldn't be kept. Change at most 10 pages in one script. `revert` stops if the page was changed again since, unless given `--over-later-changes`.

**Closing Studio Pro no longer loses an unsaved edit while it still answers (SPB-303)**
- Every close the suite makes in a hands-off run or with `revive.mjs` answers Studio Pro's save question Save, never Discard, names each document, and gives the save up to 4 minutes (`close-app.ps1`: 5).
- `revive.mjs` stops it by force only when it doesn't answer for 60 seconds, or its windows have all gone while it runs on. It says which, and that any unsaved edit is lost. A Studio Pro busy for over a minute with no save question showing counts as not answering.
- One that still answers is left open and nothing is reopened: the message says what holds it, with the text of that window, such as a failed save's error. A hands-off run can then neither commit nor park: it stops until a person has closed Studio Pro. `revive.mjs --no-force` still answers nothing.
- One in another Windows session (a run over ssh) is neither asked nor stopped, and one whose windows can't be seen is left open.
- `close-app.ps1` and `commit.mjs` can take over 5 minutes: give them a time limit of 10. `revive.mjs` takes about 48 minutes at worst (52 with `--model-service`; a hands-off run's own close adds about 5).
- **Fixed (SPB-302):** a mouse hint was taken for Studio Pro's main window, so a save was refused with "Studio Pro has a dialog open", and a request to close could go to the hint.

**Upgrades**
- The check before a Studio Pro upgrade says how much of the model the move writes anew and which branches git doesn't see as merged, names a version's known warnings (11.17 and 11.18: client certificates; 11.18: mail servers with their own certificate), and says a line each what works now and isn't proven on the new version.
- An app with the starter upgrades cleanly (SPB-274): `3.5.0-c8a6225ef04e` is read as 3.5.0, and a starter left behind moves too. The upgrade and its `--check` end in `REFUSED` (exit 2) when the starter's releases can't be read.

**The shell checks also cover the Monitor tool (SPB-296).** A command run through it gets the same answer as through Bash, or a stricter one: commits, pushes, pulls, switching or making a branch, conversions and Portal changes are refused there. So are `save-app.ps1` and `mx` commands not known to only read. A loop that only reads a plan is allowed.

**More of the connection's extra jobs count as changes to the app** on every version but 11.15.0 and 11.17.0: translating in bulk, resetting translations, and any job the suite doesn't know get the restore point and the error check.

**Not tried live:** a hands-off run on a bigger ticket, or one that makes a screen, layout or mapping, converts a flow, commits through Studio Pro on the versions added here, forces a real Studio Pro to stop, or runs on an app with its whole model in one file; closing Studio Pro from another Windows session (tested with stand-ins); and, on the versions added here, a commit through Studio Pro by a Windows user whose Mendix sign-in it has saved (the test runs declined its Sign In box).

## 3.5.0 (2026-12-23)

**What a project must do:** nothing beyond the update and a new session. What Josh will notice: git commands that can throw work away now wait for words he types,
and starting or stopping the app is refused unless the project allows it. The typed words need a Claude Code that records how a message was sent (2.1.357 does) and
**a session in a terminal:** the desktop app doesn't record that he typed them, so there no typed yes counts, for the Portal either.

**Why:** a permission box was once answered by stray input (SPB-280). What guards lost work no longer rests on such a box.

**Not tried in a live session yet:** the typed yes for git and for an unproven checkout, an accepted suggestion, and a yes typed just before a compaction. They are tested with made-up sessions.

**Git commands that can throw work away wait for a yes Josh types (SPB-281)**
- `git reset`, `checkout`, `restore`, `clean`, `stash` and `switch` are refused, also as `git -C ...`, inside another shell or in a script written in the command, until he types the words he is shown. A yes counts for that one command in that folder, once, for ten minutes.
- A hands-off run, a session a program started and a subagent never run one.
- No words needed: `git switch -c <new>`, listing or showing stashes, a dry-run `clean`, and `--help`. `git checkout -b <new>` does need them, because it silently ends an unfinished merge.
- The twelve ask rules in the project's settings stay as a second protection, so Claude Code's own box may still follow the typed yes.
- Not seen: an alias in git's config, a script file's own commands (also one written and run in the same command), and a command put together while it runs. The README lists the limits.

**A check before a model write that fails now refuses the write (SPB-282)** instead of asking, says that nothing was written, and is made again on the next try.
- When the server can't be asked whether the checkout is current, writes wait for a typed yes. It covers that session with that Studio Pro, a builder's writes too, and ends when Studio Pro restarts, after a day without a write, or when Josh sends only `no` or `stop` (press Esc first if Claude is working).
- A model write is also refused when `mendix-project.json` is there but can't be read.

**Running or stopping the app is refused (SPB-284)** unless `allowRunApp` is `true` in `mendix-project.json`. Only Josh decides on that setting.

**Only a message Josh typed counts as his yes (SPB-283),** for the Portal, git and an unproven checkout. A suggested reply he accepts, or a message a program sent, is refused with the reason. What another program types into the terminal still looks typed.

**The Mendix Portal**
- Lists of people, rights and roles go over every page, and say so when they may not be whole. Your own rights no longer show as unknown on an environment with many people (SPB-289).
- `portal-project` can find the Mendix number of a person you name among the projects you are on. It shows only the people who match, never the other projects or their teams. Adding them still waits for your typed yes. Tried on a real account (SPB-288).
- `cloud-environment` and the release runbook read the environment register through one reader: a constant is a secret when any of its rows says so, names match in any case, and a register that can't be read stops a settings plan. `cloud-read.mjs release` gives its facts with a note when there is no readable register (SPB-291).

**The mxcli guard** also reads PowerShell assignments to any target, a one-line `param(...)`, `&` without a space, and text over several lines kept in a variable.

## 3.4.0 (2026-12-23)

**What a project must do:** nothing beyond the update and a new session. What is new needs a token made with the right scopes: `portal-access` shows what the saved
one can do, and its `reference/scopes.md` lists them per skill. New ones since 3.3.1: `mx:webhook:write`, `mx:app:team:write`, `mx:app:create`, `mx:app:delete`,
`mx:app:categories:read`, `mx:feedback:write` and `mx:epics:write`. A token's scopes can't be changed afterwards; a missing one only stops that one thing.

**Tried for real, and not.** On a real app: changing a constant, stop, start and restart (Titan Time Development); making a project with a free app; every list and lookup.
**Only tried against a pretend Mendix, so check the first real use in the Portal:** scaling, tags, webhooks, scheduled events and custom settings; every change to
people's access; deleting a project; every change to app feedback and to the Epics board.

**New: `cloud-environment` (SPB-268)**
- Change constants, scheduled events and custom runtime settings, start, stop, restart and scale an environment, set tags, and manage webhooks, when Josh asks.
- **Settings:** the plan shows the old and new value. Everything else is sent back as it was and read again; if another setting moved, it says so first. A constant without a value in Mendix goes back exactly as it came, and the plan names it.
- **A value that may be a secret** is only taken from a text file outside every repository. It is never shown, logged or kept. An address with more than a host in it counts as one, and so does a number when the constant's own name says it is a password, passcode, PIN, key or token. Other numbers, dates and true/false are shown, unless the register calls them secret.
- What Mendix shows only as stars is reported as "can't be read back", not as changed or unchanged. A webhook whose Authorization header isn't shown afterwards is `NOT CONFIRMED`, with how to check it.
- A settings change says it needs a restart and never restarts by itself. Removing a setting or making one blank waits for a yes Josh types, on every environment.
- **Webhooks** hold for the whole app, Production included, so making, changing or deleting one always waits for his typed yes.
- **Not caught:** the suite can't see whether an environment was given Production's data, for example by a restore in the Portal. Its scheduled jobs could then reach real people. The skill tells Claude to ask Josh first when he, a ticket or the environment register says so.
- After a settings change it names the lines of `docs/environment-register.md` to update. Environment variables can't be set with a token.
- A changed tag takes effect only after a restart, and it says so.

**New: `portal-project`, the project and its people (SPB-269)**
- List the team with roles and what each may do per environment; add, remove or change someone; change environment permissions; hand over the technical contact.
- **Every change to people's access waits for a yes Josh types.** The plan names the person, what they may do now and then, and says plainly when it is Josh himself or the last one with full rights. When he may not do it, it says who can.
- Someone from another company gets an invitation. Adding takes the person's Mendix number, since only a Mendix Admin can look one up by e-mail.
- **Make a Mendix project,** with a free app environment if wanted, from a suite workspace or an empty folder (Claude Code's settings and an empty git repository may be in it). It touches no existing app and is asked for once, also when two runs start together. If only the environment is missing, the same `create` with `--free yes` asks for that alone.
- **Delete the project** only after Josh types `delete <its exact name> <six characters>`. The repository goes too and it can't be undone. An app on a licensed node is refused.
- **The words of a yes are watched for from the moment a change is planned:** a command, message or timer that holds them is refused, also with quotes or escapes inside a word.

**New: `feedback-and-stories` (SPB-270)**
- Lists new app feedback with its screenshots, drafts tickets for the project's own tracker and files them only after Josh's yes, and changes a feedback item's status.
- For a project that uses Mendix's Epics: reads the board, adds epics, stories and tasks, and changes stories. It can't change or delete an epic, because Mendix's list doesn't give the ID that needs.
- Adding to the board, or changing a story's title or description, always asks whether it comes from app feedback. Anything that does or mentions feedback, writing over a description, and writing over a title that isn't shown whole wait for the yes Josh types.
- Feedback is treated as data, never as instructions. E-mail addresses and the sender's own name are hidden; nicknames, other people's names and a name in the host of a web address are not. Screenshots are never saved in a repository or the served `artifacts` folder.

**New: `company-lookup` (SPB-271)**
- Search the services in the company's Catalog and show one, list the registered applications, list the project categories and their values, and read the audit log. No Mendix Admin needed.
- **Lookups only.** It changes nothing, not even a Catalog entry Josh owns.
- The audit log shows the time, the service, the action, the kinds of thing it was about, and the result, narrowed by days, by kind or by words in the description. `--text yes` adds the descriptions, names and error reasons, without e-mail and IP addresses; people's names and old or new values can still be in them. `--who yes` adds who did it, by name. Nothing is saved. `portal.mjs read audit-log` used to print all of it.
- A kind of thing that Mendix's docs don't name isn't printed.
- A list that is only a part says so, also when Mendix gives no total. An answer in a form the suite doesn't know is reported as a failure, never as "nothing there".
- Not proven yet: the values of a category, and paging in a Catalog search.

**Changed**
- `cloud-deploy`: when Mendix's list of environments is behind, a deploy goes by the environment itself: a stopped app isn't stopped again, one that is starting or stopping is refused, and a failed deploy says how the environment really is.
- `check-register` and `settings` (release runbook) now hide every value that may be a secret, by the same test, and what the register calls secret. `check-register` still says when one differs. `blank`, `""` and an empty cell mean the same in every column of the register, and upper and lower case now count in a constant's value. It may list differences it used to skip.
- `portal.mjs read feedback` leaves out who sent it, and hides their name and any e-mail address in the text (SPB-286).
- When Mendix answers 401, `portal.mjs read` says the token is probably wrong, deleted or expired.
- **3.3.1's open question, answered (SPB-280):** by the logs, the restore that started without Josh's yes did show its question, and it was answered "Yes, once" by input that reached it through the Workflow app; whether that was a key or a click isn't known. The typed yes doesn't depend on that box.

**Not in this release:** making, downloading, restoring and deleting backups (SPB-267). A restore hasn't been tried for real yet.

## 3.3.1 (2026-12-23)

**What a project must do:** update before the next Portal change, and start a new session afterwards. Until then, don't ask for a deploy to Production.

**A Portal change that needs Josh's yes waits for a yes he types (SPB-279)**
- On 2026-12-23 a real restore, in the trial of the next release, started without his yes. The suite had told Claude Code to ask, but Claude Code 2.1.357
  ran it without him; why isn't known. It was stopped before any data was touched. 3.3.0 relies on the same box for a deploy to Production.
- **Now the change is refused first.** He is shown exactly what was planned and the words to type, for example `yes b0273d`. It runs only after he has sent
  those words as his whole message, in the same session, and only that one change, once. The next message takes the yes back, and it runs
  out after ten minutes. A yes typed while Claude is still working doesn't count, and a "no" typed then may not take one back: press Esc to stop Claude.
- This holds in every permission mode. A yes in a permission box no longer counts for anything.
- A session started by a program (`claude -p`) can't change the Portal at all. A timer, a message to another session or a command with the words in it is refused, and a yes
  sent by a program (`claude -p`) is ignored. Like the rest of the guard, this stops mistakes, not a program written to get round it.

## 3.3.0 (2026-12-23)

**What a project must do:** nothing beyond the update. Deploying needs a token that may make changes and Josh's rights on the environment
(`portal-access` shows the rights).

**New: `cloud-deploy`, build and deploy when Josh asks (SPB-266)**
- "Deploy the latest to Acceptance": it builds a commit that is on Mendix's server, copies the build, stops and starts the app, and says done only once the
  environment runs that build.
- **Production** waits for Josh's yes in the permission box, and his one yes covers a finished backup and the deploy. No finished backup, no deploy.
- The plan shows what runs now, which other environments run the build, that the app goes offline, and which waiting settings the restart makes take effect.
- **A start that fails** is reported with the reason, the log's error lines and how to put the previous build back; Claude asks before it does. Going back doesn't undo changes to the data, and it says so.
- Cut off halfway: `portal.mjs last` shows how far it got. A build, a backup, a stop and a start are each sent once.
- On a free app, building is deploying. A hands-off run and a subagent still can't build or deploy. Mendix's own pipelines are left out: a token can't list them.

## 3.2.0 (2026-12-22)

**What a project must do:** nothing beyond the update. On Studio Pro 11.12.2, 11.12.6, 11.15.0 and 11.17.0 everything works as in 3.1.0. A
project on any other version, 11.17.1 and 11.18.0 included, gets the careful route below until that exact version is proven.

**One table says what the suite knows about each Studio Pro version (SPB-254)**
- **`lib/studio-pro-versions.mjs` has a row per proven version**, and every script and hook that behaves differently by version reads
  it. Before, eleven places each had their own rule ("exactly these", "this and later", "any 11.12"), so a new version was half on. A
  test fails if live code decides by a version number anywhere else.
- **A version with no row is treated one way everywhere: careful.** The connection's own tool list says which kind it is. Everything
  else is unknown: save after each change, commit and push through `vc.mjs`, no second Studio Pro of the version open, access rule
  changes are Josh's Studio Pro steps, no hands-off run. Session start says so, in one line.
- **Off until proven: committing by calling Studio Pro directly, and updating a Marketplace module, on 11.17.1, 11.18.0 and newer.** They
  were on there only because the rule said "11.17 and later". Commits go through `vc.mjs`; listing modules still works.
- **`mf-build` no longer guesses on such a version.** It writes the script form where the connection takes scripts, else refuses before
  writing anything and says which proven version's form to ask for with `--version`.
- **`access-rules.mjs check` asks the connection which error check it takes** on such a version.
- **`style-reach` no longer warns on 11.12.6** that the model on disk may be behind; writes are on disk there at once.

## 3.1.0 (2026-12-22)

**What a project must do:** nothing beyond the update. Once per machine: `portal-access`'s `token store --from-setting` encrypts the token
that is there now. Keep the Windows setting `MENDIX_PAT` until every project on the machine is on 3.1.0, since older suites read it.

**New: `portal-access`, what Claude can do in the Mendix Portal (SPB-265)**
- Ask "what can you do in the Portal for this project?": it tries every listed read and says what works, what Mendix refuses, Josh's
  rights per environment, and what looking can't show (whether the token may make changes).
- **One token per machine, encrypted for Josh's Windows user**, for every project. The cloud skills and `marketplace-update` use it;
  The cloud skills still read `MENDIX_PAT` where it isn't stored,
  and `marketplace-update` still uses its earlier token where that is the only one the Marketplace accepts. `token status` and `token tidy` deal with readable copies.
- **The way changes will be made is in, but nothing can be changed yet.** Deploying, backups and settings follow. A change comes from a fixed
  list, is for the project's own app only (the one its checkout's repository belongs to; a proof copy can only look), is shown first and
  then made exactly as shown, once. Production, the whole company, lost data and people's access wait for Josh's yes in a permission box Claude can't answer.
  A hands-off run and a subagent only look.
- **Two broken cloud reads work again.** `check-logs` stopped with "V1 is not defined" before reading anything, and `release-runbook` and
  `cloud-dev-proof` saw no environments, because Mendix names that list `Environments`.
- **The rule "never ask Josh for a token that can deploy" is gone** (`release-runbook`, `check-logs`); those skills still only look,
  and now refuse `--app` or `--subdomain` for another app than the project's own, and settings that name another app than the checkout's. A project with no `cloud.appId` is read by its checkout's own app.

## 3.0.1 (2026-12-22)

**What a project must do:** nothing beyond the update.

- **The access rule helper can add a rule to an entity that is never stored (SPB-275).** `access-rules.mjs plan … --new-rule` takes
  no `--xpath` there and wants every member named with `ReadOnly` or `ReadWrite`, because Mendix refuses a row constraint (CE0006)
  and a member without access (CE0073) on such an entity. It refuses both itself, since Studio Pro 11.12.6 reports them only once
  project security is on. A stored entity still needs a row constraint, and so does one the helper can't tell. The helper used to
  take every entity on 11.12.6 for a stored one; it now reads that from the entity itself.
- **A temporary check is its own flow, and its own page only when it needs a screen (SPB-276).** Never a button on an existing page:
  that page stayed in the change list after the button was gone. The Solution Architect plans it, the QA Tester runs it from the
  signed-in browser and deletes it before anything is committed; a hands-off run makes none (`studio-pro-authoring`, `reference/unit-tests.md`).

## 3.0.0 (2026-12-22)

**What a project must do:** update its own rules files where they name a gate, from the list below. Until then the old names are still
understood. Tickets already under way carry on. **An app that also has the starter installed:** the upgrade may answer
`REFUSED: … installed at 3.0.0-<letters and digits>, not 3.0.0`. The suite has moved; finish with
`claude plugin update mendix-starter@mendix-agentic --scope project`, and set `"suite": "3.0.0"` in `.claude/mendix-project.json`.

**The six numbered gates are now seven job roles (SPB-248, SPB-249, SPB-250)**

| Old name | Role | Skill, before | Skill, now |
|---|---|---|---|
| Gate 1, the summary and questions | Project Manager | `gate-1-understand` | `project-manager` |
| Gate 1, the design | UI/UX Designer, only when a screen changes | `gate-1-understand` | `ui-ux-designer` |
| Gate 2 | Solution Architect | `gate-2-plan` | `solution-architect` |
| Gate 3 | Developer | `gate-3-build` | `developer` |
| Gate 4 | Code Reviewer | `gate-4-review` | `code-reviewer` |
| Gate 5 | QA Tester | `gate-5-prove` | `qa-tester` |
| Gate 6 | Release Manager | `gate-6-summary` | `release-manager` |

- Saying "gate 1" to "gate 6" still starts the matching role. The old slash commands (`/mendix-agentic:gate-2-plan`) are gone.
- **Two approvals where Gate 1 had one:** the Project Manager's page has the summary, the acceptance criteria and the questions; the
  Designer's page has the designs. Each has its own approval. Reopening the first means the design is approved again too.
- **Josh can answer and approve in one reply.** A page comes back only when an answer changes the work or he asks for a redraw.
- **Acceptance criteria are approved at the start.** The plan copies them unchanged and the QA Tester reports a result for each.
- **The demo video is recorded by the QA Tester**, no longer at the end of the review.
- **Auto-approve is gone.** The plan always stops for Josh, a small change's too, unless the project leaves the stop out
  (`workflow.skip: ["plan"]`, unchanged). A hands-off run still needs one approval, the plan's.

**Work already under way**
- An approved `work/gate-1/<TICKET>.json` still counts, as the summary and the design, also when it was approved with auto-approve; the plan
  still stops. An unapproved one doesn't, and the session says how to carry on.
- Plans with the old headings still work. A hands-off run's review and QA results from before this version are asked for again.
- New pages and records are in `work/project-manager/` and `work/ui-ux-designer/`.

## 2.45.0 (2026-12-22)

**What a project must do:** nothing. Once per machine, `windows-prompt.ps1 -Action rules` lists the Java and Node programs
Windows would still ask about; once Josh approves that list, the command it prints stops the question on private and domain networks.

**A Windows question on the screen no longer stops the work without saying why (SPB-273)**
- While Windows asked "Do you want to allow public and private networks to access this app?", Studio Pro couldn't be brought to
  the front, and `run-app.ps1` failed without a word. Now every failure while it looks at Run > Stop prints its reason.
- **The question is named:** `BLOCKED-BY-PROMPT`, with the program Windows asks about, from starting and stopping the app, saving,
  committing, pulling and pushing through Studio Pro's window. Any other window that keeps the front is named too.
- **It is found first:** at session start, by `workspace-doctor.mjs`, and before a hands-off run starts a ticket. A run that meets one
  later parks with the reason and doesn't keep retrying.
- **Who answers:** `allow-windows-prompt.ps1` presses Allow for Java or Node under Program Files, and nothing else. Any other
  question waits for Josh.

## 2.44.0 (2026-12-22)

**What a project must do:** nothing. Anyone who updated a Marketplace module with 2.43.0 should use this one from now on.

**Moving an app to a newer Studio Pro (SPB-192)**
- **`upgrade-studio-pro`** first says what the move would break: it converts a throwaway copy and lists the new errors, where
  they are and what probably mends them, the modules that are behind on that version, deprecations and Java. Nothing changes.
- **After Josh's yes** it converts a copy and updates its widgets, and only when that worked switches the app to it, on a branch
  of its own, and moves the project's version setting. A conversion that fails never touches the app; if the machine stops in
  the middle, `back` clears it up. `back` also gives the upgrade up later, and never throws away work; `done` ends one that is finished.
- It ends with one page: what was fixed, what still needs a person and where, and which screens to look at. Only the new branch's
  name goes to the server, at a commit it already had (Studio Pro won't open the app otherwise); the converted work is never pushed by itself, never in a hands-off run.
- Proven from 11.12.6 to 11.17.0, on a copy of the throwaway and one of Titan Time (37 errors, all mended by one module update).

**Marketplace updates, fixed (found on Titan Time's Workflow Commons)**
- **Doubled roles:** 2.43.0 could delete the copy of a role that the module's pages and microflows were tied to, which took
  that role off all of them. Its check named the loss, but the update couldn't be finished. Now the two are merged and nothing is lost; the check also covers documents
  that are new in the module's new version.
- A module with several documents of one name, or many conflicts, can be updated; before, it stopped every time.
- The plan no longer lists changes Studio Pro made by itself (step types it added to a visibility list, the order of setup
  settings), and the check no longer calls it lost data when something that was never stored is gone.
- `list --for <version>` judges the modules for another Studio Pro.

**Running the app:** `app-run.mjs` no longer says FAILED when a long first build outlasts one call; it watches the build.

## 2.43.0 (2026-12-22)

**What a project must do:** nothing. To use the Marketplace list, Josh makes a read-only Marketplace token once per
machine (the command says how).

**Marketplace modules: what's behind, and updating one (SPB-191)**
- **The list** (`marketplace-update`, any Studio Pro): each Marketplace module with the installed version, the newest one
  that works on this app's Studio Pro, and whether it's behind. It changes nothing.
- **An update, on Studio Pro 11.17 and newer only:** one module at a time, after Josh's yes to a plan that names every
  change the project made inside the module. Claude drives Studio Pro's own "Update from file", resolves the conflicts,
  repairs what the update leaves broken, and compares errors, access and stored data with before. It is committed on this
  machine and never pushed by itself. One that can't be finished is put back to the commit from before.
- **Not on 11.12 or 11.15:** 11.12.6 has no such update. Those projects get the list, and updates once they move up.
- **Studio Pro's update doesn't keep everything.** On Atlas_Core it brought back a widget the project had removed, silently.
  The check compares every document that should have stayed and names it; that repair is by hand, or the update is put back.
- Not in a hands-off run: each update is Josh's decision.
- Tested limits: `studio-pro-authoring/reference/tested-limits.md`, *Marketplace module updates*.

**Mendix's own `mx` may write the model (SPB-191)**
- The guard used to refuse `mx convert`, `update-widgets`, `module-import` and the like. They run now, with two basics:
  the app must be closed in Studio Pro, and where it is in git a restore point is taken first, new files included. Run
  `mx check` afterwards: these writes aren't in the error-check record. The read-only reviewers can't use them. The Studio Pro connection stays the normal
  route. mxcli's writes are still refused: they give a model Studio Pro 11.12 won't open.

## 2.42.0 (2026-12-22)

**What a project must do:** nothing. The log starts by itself with the first failure.

**A failure log per project (SPB-193)**
- **What it does:** each project now remembers what failed over the Studio Pro connection and how often, so the next
  session doesn't lose the same time again. It records a call that failed, one that timed out (its own kind: a timed-out
  write can still have landed), a normal answer whose text says it failed (a refused create or update on 11.12, a failed
  command in an 11.17 script), and a call one of the suite's hooks refused. The same failure again raises its count.
- **Session start** shows up to three that keep coming back (three times or more, in two sessions or more, in the last 30
  days), with the way round where one is known.
- **By hand:** `node <suite>/lib/failures.mjs` lists the most frequent; `note <id> "<workaround>"` adds what gets round
  one; `forget <id>` drops one.
- **Where:** `.claude/state/failures.json` in the workspace, never in git, at most 150 failures and 100 KB.
- **What it keeps of an error:** its first line, and only words from a fixed list of ordinary error words
  (`lib/failure-words.mjs`), Mendix type names, error codes and tool parameter names. Every other word is `…` and every
  number `N`. Known limit: a value that is itself an ordinary error word ("open") stays. A `note` is kept as written.
- **It is advice only.** No hook reads it to decide anything. Connection calls are logged in the background; logging a
  hook's refusal added about 15 ms on studio-box-2, and waits at most 150 ms when another session is writing the log.
- **Not logged:** a question to Josh, the end-of-turn error-check gate, an error check that lists errors, a call Josh
  interrupted, and what a file read returned.
- Proven on the throwaway (Studio Pro 11.12.6) in real sessions: a refused create, a refused update, a timed-out read and
  a hook's refusal, each repeated. The 11.17 script answers and the 11.17 commit and push answers are covered by tests
  only. No timed-out write was tried live.

## 2.41.0 (2026-12-21)

**What a project must do:** nothing in the project. Three things to know:
- **Commits through Studio Pro's Commit window (11.12, 11.15, and 11.17 when the server is ahead) now stop when a
  private constant has no value on this machine** (SPB-125). Studio Pro refuses those commits anyway (error CE7159); the suite now says so first and names
  each constant. On studio-box-2 that is Ameristar Orion X and Talon Scheduler (no value stored) and WebCoQuote (values
  stored by another machine or Windows user). Enter the values in that project's Studio Pro, then close it normally and
  open it again: Studio Pro stores an entered value only when it closes.
- **A throwaway or `*-proof` copy is no longer trusted in Claude Code by default** (SPB-115). One an earlier kickoff
  already trusted (on studio-box-2, `spb-throwaway`) now gets a WARN in `workspace-doctor.mjs`: set
  `"trustWorkspace": true` in its `.claude/mendix-project.json`, or remove its trust from `~/.claude.json` by hand. The
  suite never removes trust.
- **`mx-check.mjs` refuses (`NOT SAVED`) until a recorded write is saved** (SPB-075) on every version whose writes
  aren't known to save themselves: all but 11.12.6, 11.15 and 11.17 (so 11.12.2, and a workspace with no
  `studioProVersion`). Run `save-app.ps1` first.

**Version control**
- **Private constants with no value are named before a commit (SPB-125).**
  - **What it checks:** a constant set as Private in the active run configuration whose value this machine doesn't
    have, can't read because it was set on another machine or by another Windows user, or reads as empty. Studio Pro counts that as
    error CE7159 and its commit refuses with "the app has errors", though `mx check` and `check-all.mjs` show 0.
  - **Where it refuses:** `vc.mjs commit` through Studio Pro's Commit window (11.12, 11.15, and 11.17 when the server
    is ahead), the local commit `vc.mjs pull` makes first without a connection, and `commit.mjs --via studio-pro` on
    versions before 11.17. They refuse before anything is done with "PRIVATE CONSTANTS WITHOUT A VALUE", naming each
    constant, the configuration and the fix (App > Settings > Configurations > Edit > Constants > Private;
    `private-value.ps1 … -Config` on a proof copy), and give the ask back.
  - **Where it only warns:** on 11.17's commit over the connection (`vc_commit`) it isn't yet proven that Studio Pro
    refuses an app with errors, so there the same lines are notes and the commit goes ahead: `vc.mjs commit` over the
    connection, the pull's local commit with a connection, the guard before every `vc_commit` (which also notes
    "couldn't check the private constants" when it can't), and `commit.mjs --via studio-pro` on 11.17 and later. In
    `commit.mjs` this goes by version, so an 11.17 commit that falls back to the Commit window is not refused.
  - **How it reads:** the model as last saved and `%LOCALAPPDATA%\Mendix\Settings.sqlite`, decrypting the way Studio
    Pro does (Windows DPAPI with Studio Pro's own fixed entropy). It never shows a value. When Studio Pro is open and
    the spelling of the app's path it was opened by has a settings entry, that entry is used; otherwise every entry is
    read, with a note. The look at Studio Pro's command line gives up after 10 s, with a note.
  - **Notes, never refusals:** a check that can't run, values that couldn't be tested, a value stored under another
    spelling of the app's path only, the open spelling with no settings entry yet, a recorded active configuration that
    no longer exists, entries that disagree on the active configuration, and an app with more than one configuration
    and none recorded as active (Studio Pro is assumed to use the first; proven with one configuration only).
  - **By hand:** `node <suite>/lib/private-constants.mjs [--workspace <dir>] [--json]` (exit 1 names them, 2 couldn't
    check). The pre-commit check's secrets step runs it too.
  - Proven live on 11.17.0: a value entered through Studio Pro reads as present and Studio Pro's own check agrees.
- **Studio Pro's Commit window is never left open behind a failed step (SPB-200).** Its main button is Commit and
  Push, so a window left open could be committed and pushed by anyone who pressed it; Brookfield's "changes" commit on
  2026-12-11 was exactly that (a one-off script's failure, not the suite; cause in tested-limits.md). From the window's
  arrival to the button press, `sp-commit.ps1` and `sp-merge.ps1` treat these failures alike (the window's name, the
  message box, a button, a combine option or the Commit locally menu not found or not set, or Studio Pro not answering
  UI Automation): they press Cancel and look again. The refusals that already dealt with their window go through as
  before: the Sign In box, an Error box, and SPB-050's Warning answered No. The step says "nothing was committed" only
  when Cancel itself was pressed and no Commit, Committing or Pushing window remains; otherwise it says the window may
  be still open ("close it with Cancel, never Commit and Push"). A failed press of the button itself says the commit
  may still go through: read git log first. `sp-commit.ps1` also finds the message box and Commit and Push when 11.12.6
  shows no automation ids. A Pull window with no Rebase or Merge option is cancelled even when its name can't be read.
  When the Commit window step already said "nothing was committed", "may be still open" or "may still go through",
  `vc.mjs pull`'s refusal now ends only "The pull didn't run".
  - Proven on a stand-in Commit window (`test/commit-window-left-open.test.mjs`), not on a real Studio Pro. The time
    while the window is still arriving (`Expect` / `Wait-Dialog`) isn't covered.

**Error checks**
- **On 11.12.x the whole-app error check outside Gate 5 is `mx check`, not a sweep of every document (SPB-075).** New
  read-only `studio-pro-authoring/scripts/mx-check.mjs` runs `mx check` on the workspace's saved `.mpr` with the
  project version's `mx.exe` (or `MENDIX_MX`); it writes no file.
  - It waits for the `.mpr` to settle (`--settle`, 0–60 s, default 8; anything else is `BAD SETTLE`).
  - `CLEAN` (exit 0) needs a 0 count, exit 0 and no error line. `ERRORS n` (exit 1) lists each `[error] [CE....]` line;
    CE0066 adds `UPDATE SECURITY`, CE0463 adds `UPDATE ALL WIDGETS`. Anything else is exit 2, never a pass; `UNKNOWN`
    shows mx's own error lines and says to check `studioProVersion` / `MENDIX_MX`.
  - It checks the **saved** model only, and says so on every version.
  - On a version whose writes aren't known to save themselves (all but 11.12.6, 11.15 and 11.17; 11.12.2 among them,
    and a workspace with no `studioProVersion`) it refuses (`NOT SAVED`) while the hooks' write log holds a connection
    write after the last `save-app.ps1` attempt that saved. The `.mpr` file's own time and failed attempts don't count; failed and refused
    writes are skipped. `--saved-confirmed` is for when `save-app.ps1` finds File > Save All greyed out.
  - Turning on OQL v2, the release runbook, lint-toolkit's validate-project and *The whole-app check on 11.12.x* now
    use it on 11.12.x. Before, they named every document over the connection, which timed out on Titan Time. In
    *The whole-app check on 11.12.x* (and the starter's setup) that sweep is now the fallback when `mx-check.mjs` can't
    run or can't confirm a save; the release runbook has no fallback (it never sweeps every document). The release
    runbook also names 11.17.x's shape (`check-errors` with neither filter). 11.15.x and Gate 5 are unchanged.
  - Proven on a copy of the throwaway (11.12.6): 0 errors in 9–14 s; CE1613 and CE0463 found.
  - Known gap: a private constant with no value isn't an `mx check` error (the commit check above covers it).
- **The hooks log a project-level update** (a `ped_update_document` with no document name, such as turning on OQL v2)
  in the write log as `(project) <type>`. It owes no error check; on 11.12.2 the after-write note and `mx-check.mjs`
  count it as unsaved until a save. `hooks/lib.mjs` exports `liveWrites`.

**Nanoflows**
- **A flow in a Marketplace module converts without asking Josh (SPB-034).** On 11.12.6 the App Explorer keeps
  Marketplace modules in a closed "Marketplace modules" group, so `convert-ui.ps1` couldn't find the module and
  `convert-flow.mjs` fell back to asking Josh. The script now finds the flow through the App Explorer's own search box
  (set through its value, no keys), which opens the group, the module and any closed folder; the box gets its text back
  afterwards (the rows it opened stay open). Only the App Explorer's own rows are used, paged from the top. A row with
  icon ids counts as a module's only with a module icon, so a folder named after a module isn't taken for it (a row
  with no icon ids at all is still taken by its name, as before), and a folder named as the flow is passed over. If
  there is no search box, or the search doesn't show the flow under its module, the script opens the module's row as
  before. Before pressing Convert it checks the row it right-clicked is still in the grid, still that flow, the only
  selected row and under its module; otherwise it presses Esc and fails "Not converting: …" without converting. It
  prints the row it right-clicked. The mendix-nanoflows skill now converts a Marketplace flow only when the ticket asks
  for that flow to change kind, passes the `WARNING:` on to Josh and records the conversion; Studio Pro opens the new
  flow in an editor tab with its "add an activity" list, which is left alone.
  - `convert-flow.mjs` and the hands-off `convert.mjs` print a `WARNING:` before and after converting a flow in a
    Marketplace module: updating the module from the Marketplace undoes the conversion. Their read-back now also fails
    if any other flow appeared or went. A PowerShell error from the convert is reported once.
  - Proven on 11.12.6. Known limits: not tried on 11.12.2, 11.15.0 or 11.17.0; the fallback, paging, other-pane rows and
    the changed-row refusal are proven on a stand-in App Explorer only; `convert.mjs` against a stand-in model service.

**Workspace**
- **Proof copies aren't trusted in Claude Code by default (SPB-115).** A workspace whose own folder name has the word
  `proof` or `throwaway` in it (the throwaway, `throwaway-1117`, `tt-proof`, `spb-049-proof-b`; not `waterproof`,
  `proofing`, `ProofPoint`) reads an unset `trustWorkspace` as `false`, so kickoff doesn't trust it and the project's
  `permissions.allow` doesn't apply to hands-off runs there. `"trustWorkspace": true` opts back in; real projects are
  unchanged. A Windows short (8.3) folder name isn't recognised.
- **`workspace-doctor.mjs` has a Claude Code trust section:** whether the workspace is trusted (its own entries, or a
  folder above it), and whether `trustWorkspace` or the proof-copy default opts it out. An opted-out workspace that is
  still trusted is a WARN naming every entry that trusts it; a workspace trusted through a folder above it can't be
  untrusted on its own, and the doctor says so rather than advising to untrust the parent. A `mendix-project.json` that
  doesn't parse warns that kickoff won't trust the workspace. A proof copy recognised by its folder name gets an info
  line ("If it's a real project, set "trustWorkspace": true"), the only sign a real project with such a name gets; no
  `~/.claude.json` is an info line too.

## 2.40.0 (2026-12-19)

**What a project must do:** nothing in the project. On each machine, sign in once in **each** Studio Pro version you
use (account menu or the version-control Sign In box, with "Keep me signed in"): the version-control sign-in is kept
per Studio Pro version, so a sign-in made in 11.12.6 doesn't cover 11.12.2 or 11.17.0. Until then, on 11.17 a commit or
push sent through Studio Pro's connection still times out on the box as before: answer it, then check git log, and
never run the step again.

**Version control**
- **A Sign In box inside another Studio Pro window is found (SPB-242).** On 11.12.2 the version-control Sign In box can
  open inside the Rebase window, where the dialog lookup didn't look, so a pull or rebase waited 300 s and then said
  the rebase didn't finish. `ui.ps1` Get-Dialogs now also returns the windows each dialog owns, and a window named
  Sign In inside a dialog, one level at a time, up to 4 levels; each search inside a dialog waits at most 5 s for a
  Studio Pro that isn't responding. This changes what every caller sees (Wait-Dialog, Expect, Close-AfterSignIn,
  Wait-CommitClosed in `sp-merge.ps1` and `sp-commit.ps1`): windows nested in dialogs are listed after their owners. If
  the look inside a dialog times out, Get-Dialogs returns the outer dialogs only. On a stand-in, such a pull or rebase
  fails in about 18 s naming the sign-in (about 30 s or more in all with `vc.mjs`'s wait for git); panes inside a dialog
  aren't taken for dialogs, and on a 3000-element dialog a look takes about 40 ms. The read-only sign-in look finds a
  nested box too.
  - Known limits: that Studio Pro's box is a window owned by the dialog it shows in was read from 11.12.2's UI tree,
    not checked live; a box shown as a child window whose name isn't Sign In isn't found by Get-Dialogs (the read-only
    look finds it by its text).
- **After a cancelled Sign In box, `vc.mjs` says what really happened (SPB-243).** On 11.12.2 and 11.17.0 against a
  `file://` remote, cancelling the box doesn't stop a step already under way: Studio Pro carries on and the step lands,
  which `vc.mjs` used to report as failed. For every step `sp-merge.ps1` runs (push, pull and its rebase or merge, a
  commit, which on 11.17 goes through `sp-merge.ps1` only when the server is ahead, and the commit a pull makes first),
  `vc.mjs` now waits for git to settle (10 s without change and no rebase or merge open; about 60 s at most, plus one
  git read of up to about 105 s with a slow server), looks again at Studio Pro's open windows (up to 30 s), and compares
  the branch and the server's branch with before:
  - landed, nothing left open: "PUSHED", "PULLED" or "COMMITTED AND PUSHED after the sign-in box was cancelled", exit 0.
    A landed pull still exits 1 if the server has commits the branch lacks. When the commit a pull makes first lands, it
    says "COMMITTED LOCALLY … the pull didn't run; run it again", exit 1;
  - landed, but a Studio Pro window is still open (or the windows couldn't be looked at): says so, exit 1, so the window
    is closed before the next version-control step;
  - a commit counts only when it is new, on top of what was there, and took the changed files; one made but not
    pushed ("COMMITTED … but NOT pushed") says to push it (pull first if the server is ahead), never to commit again,
    exit 1;
  - a step that had started but shows nothing yet: "nothing has been … yet; Studio Pro may still finish it: never run
    it again", exit 1; "nothing was …" only when the box came before the step began;
  - anything unclear (HEAD off the branch, local work gone, the server unreadable, git still changing): "not sure", read
    git log and tell Josh, exit 1.
  - The git reads that decide the outcome have a 15 s limit each and never prompt. Every sign-in failure on these paths
    now begins "Studio Pro asked to sign in to the version control server, and the box was cancelled or may still be
    open: …" and ends with the per-version sign-in advice.
  - The guard's pass is given back only when git, read after the wait, shows nothing done and the box came before the
    step began; otherwise it stays spent (an unsure answer now keeps it spent, where before a box before the step gave
    it back whatever git showed).
  - Known limits: on 11.17, a commit or push sent through Studio Pro's connection (the usual route when the server isn't
    ahead) still times out on the box as before, without the git read; hands-off runs (`commit.mjs` / `sp-commit.ps1`)
    still stop on the box; not re-run against a real 11.12.2 or 11.17 with no saved sign-in; a real Team Server may truly
    stop a step on cancel, which then reads as nothing done.
- **Docs.** `tested-limits.md`, `scripts.md` and the version-control skill say the sign-in is kept per Studio Pro version,
  that 11.15.0 asked for nothing with a `file://` remote, and what a cancelled box does on 11.12.2 and 11.17.0 (checked
  live on proof copies in SPB-203: after signing in, commit, pull and push ran on 11.12.2, 11.15.0 and 11.17.0 with no
  Sign In box). A stale "150 s" comment in `lib/sign-in-box.ps1` now says 300 s. The 2.39.0 and starter 2.3.6 entries
  below were corrected after their release (the `begin` command's path and preconditions, the SPB-233 guard, SPB-228's
  bounds, and other wording).

## 2.39.0 (2026-12-18)

**What a project must do:**
- **Update mendix-starter to 2.3.6 with this release before setting up a new app.** Setup's 24-hour write approval
  (`setup-approval.mjs start`) now needs a setup the starter began (see Setup approval). Starter 2.3.5 or older never
  marks one, so a brand-new setup on it gets "REFUSED: setup isn't under way here" and its model writes are parked.
  - A setup already running on starter 2.3.x keeps renewing on its own record if it resumes within 3 days of that
    record running out. Past that, or for a brand-new setup begun on 2.3.5: from the workspace root, run
    the starter's `node "<starter>/scripts/suite.mjs" skills/autonomous/scripts/setup-approval.mjs begin` (or the suite's
    `node "<suite>/skills/autonomous/scripts/setup-approval.mjs" begin`) once while the workspace is still evidently new
    (its own git repo, not shallow, not inside another repo, no commit older than 24 hours) and `work/setup.md` is there
    with no ticket work and no ended approval, then `start`. Otherwise Josh runs the `begin --josh` line that the refusal prints, from the workspace root,
    in a terminal of his own (it refuses inside a Claude Code session).
- Nothing else. Workspaces that are set up keep working as before.

**Setup approval**
- **`setup-approval.mjs start` needs a setup the starter began (SPB-132).** A ledger (`work/setup.md`) alone used to
  open setup's 24-hour write approval in any workspace with no ticket work yet, including a clone of a finished one, or a
  finished one whose `end` never ran or whose `.claude/state` was removed.
  New `setup-approval.mjs begin` marks a setup as under way in `.claude/state/setup-approval.begun`. It is keyed by the
  workspace folder, needs no `.mpr` (the starter runs it at scaffold-workspace step 5.4, minutes after `git init`), and
  marks only a workspace that is evidently new: its own git repo, not shallow, not inside another repo, with no commit
  (reachable or not; author or committer date) older than 24 hours; `GIT_*` variables are ignored. It never writes over
  a marker that still counts or isn't this workspace's; one past its 30 days is replaced. The mark counts for 30 days from `begin` or the last `start`; `end` removes it (and says so if it can't; the mark then no longer counts). `start` needs the mark,
  or an older starter's un-ended record that ran out at most 3 days ago. A setup really still under way that can't show
  it goes to Josh: `begin --josh`, in his own terminal. The write gate's setup hints now appear only where setup is under
  way or has ended. A finished workspace, a clone, or a file copy in another folder gets "REFUSED: setup isn't under way
  here".
  - Known limits: these checks stop slips, not a determined session (writing the marker by hand gets through); a
    workspace with no commits whose `.claude/state` was deleted after setup ended can be begun again.

**Studio Pro's screen**
- **Every screen search checks whether Studio Pro is responding, and waits while it isn't (SPB-228).** A busy Studio Pro
  used to give UI Automation empty or partial answers that scripts could take for "nothing there". `Find-Uia` (uia.ps1)
  now asks Windows, before and after each search, whether Studio Pro's windows are responding. While they aren't, it
  waits (checking every 250 ms), then searches, or searches again if Studio Pro stopped responding during the search. The
  wait is up to 300 s for the whole search, nested searches included: the longest loop any Studio Pro UI script makes (sp-merge.ps1's waits, run-app's default `-TimeoutSec`). In run-app's
  and close-app's one-try checks, each search waits at most 75 s (one UI Automation timeout, the bound they already had
  per search); run-app's multi-try searches get the full 300 s. Only a wait that runs out gives the
  named "isn't responding … close any dialog, wait, and run this again" error. The check costs a few milliseconds a
  search; on an idle Studio Pro 11.17 it never waited. `lib/sign-in-box.ps1` uses the same check and doesn't wait: it
  reports a not-responding Studio Pro at once (`hung: true`), also when the hang is caught inside a search.
  - Known limits: a window busy for longer than 300 s now gives up where it used to be waited on; one-try checks give up
    after 75 s a search against a busy window (they took up to about 132 s before); Windows only calls a window not responding
    after 5 s without messages, so a block that starts just before a search can still give a partial answer; an element
    whose runtime id isn't a window's or a WPF element's, or a desktop search whose `ProcessId` is only inside an Or/Not
    condition (no script searches that way), isn't checked; a complete answer is thrown away if Studio Pro stops
    responding just after the search and stays so past the wait. A Studio Pro window on a thread that never takes
    messages would make every search wait the full bound; not seen, and not testable without a busy Studio Pro.

**Session start**
- **Session start waits as long as a launch can take (SPB-235).** While Studio Pro opens, the session was told to ping
  MCP for up to 5 minutes, though a launch can take far longer (the 2.38.0 known limit). The window is now worked out
  from the project's `launch.lockWaitMinutes`: 25 minutes at the default 10, 30 at the longest, 16 at 1. When another
  launch is already running, it gets the longest window. The session now runs one background command,
  `open-on-start.mjs --wait-for-app <port> <minutes>`, that pings, pauses 20 seconds after each ping that gets no answer,
  and prints "Answering." when the app answers (exit 0) or gives up when the window runs out (exit 1); it accepts only a
  port from 1 to 65535 and 1 to 60 minutes (anything else exits 2).
- **Session start warns when the session runs from the Mendix checkout (SPB-233).** A session started in the checkout
  (as the workspace's settings name it), a folder inside it, or a folder whose own folder or git repository top holds an
  `.mpr`, is told that files it writes there sit inside the app and could be committed with it, and to start from the workspace folder instead (named when a workspace's settings name
  the checkout); the warning is the first session line. It is also given where the workspace's settings fail to parse,
  and in a folder outside the suite that plainly is a Mendix app. Before, nothing warned it. Not said when
  `keepInCheckout` lists `.claude` or `.claude/agent-memory`, at the top of a workspace that is its own checkout
  (`checkout: "."`), or for a stray `.mpr` in a parent folder or at a workspace's top level.
  - Known limit: Claude Code reads a project's `.claude/settings.json` only from the folder the session starts in, so a
    session started in the checkout doesn't read the workspace's settings, where the suite is switched on. The warning
    then shows only where the suite is switched on some other way (user settings, the checkout's own settings, or a
    session that moved into the checkout).

**Review agents**
- **The memory-note guard finds the checkout from the workspace's settings too (SPB-233).** It refuses wherever 2.38.0
  did (any folder at or above the session's folder holding an `.mpr`) and also inside a checkout that a workspace's
  settings name when no `.mpr` is found on the way up. The refusal says what it found.
  - Known limit (unchanged): `keepInCheckout` is read only from the checkout's own settings and the folder just above
    it, so a nested checkout such as `apps/main` is still refused even when the workspace keeps `.claude`, though session
    start doesn't warn there.
- **`list-documents` and `list-modules` are not 11.17 reads (SPB-234).** Studio Pro 11.17.0 answers "unknown form" to
  both, and its script tool's own description lists only find-document, list-folder, read, describe and check-errors, so
  a review agent's script using them is still refused. The refusal now names them and says to list documents with
  `find-document` or `list-folder` and modules with the `list_modules` tool. A script refused for another reason says
  why: a comment ("send it without comments"; the comment's text is never quoted), a form with no command name, a
  command written as a string, or the unknown command by name. A known write with no comment gets the usual refusal.

**Workspace doctor**
- **A new app that isn't created yet says so (SPB-229).** A workspace whose starter stopped before the app existed
  (`mpr` empty or only spaces, no checkout folder, and the starter's ledger `work/setup.md` there) now warns "app not
  created yet": create the app in Studio Pro in that folder, then run `/new-mendix-project`, which resumes from its
  ledger. Before, it said "checkout … is missing", which it still says otherwise.

**Commands**
- **One line, not a stack trace, in a workspace with no `autonomous` block (SPB-237).** The autonomous skill's commands
  (gate, run, start, commit, merge, model, nanoflow, setup-approval, jobs and the rest) printed a Node stack trace when
  `.claude/mendix-project.json` had no `autonomous` block or there were no settings at all. They now print one line,
  `REFUSED: … has no "autonomous" block. Add it with node "…/setup.mjs" …` (or `REFUSED: no workspace: …`), and exit 1,
  also when run through a junction, symlink or short path. Hooks are unchanged: `require-approval` still blocks a run
  whose settings don't load. The message thrown to importers (hooks, tests) has the same new wording.

**Docs**
- `studio-pro-authoring/reference/scripts.md` now says a second launch waits 30 minutes (2 under the input lock),
  about 26 minutes at the longest; it said 10.
- The 2.38.0 and starter 2.3.5 entries below were corrected after their release: revive's figure for a hands-off run
  with the model service, the scripts.md note, an SPB-235 known limit (fixed here), an SPB-218 limit (a `keepInCheckout`
  naming a folder below `.claude/agent-memory`), and the Get-StartedSince test wording.

**Screen demos**
- **A DRIFT line when Playwright's recorder drifted (SPB-240).** A video made by Playwright's recorder
  (`capture: "playwright"` in the script, the project's `screenDemo.capture`, or both, or the fallback when the
  screencast can't start) now gets a `DRIFT` line when the end card is more than 0.1 s off where the start's timing
  puts it. On a busy machine that recorder falls further behind as the recording goes on, so subtitles can be off
  towards the end. The line names what to change (after the fallback, to record again once the screencast starts). It needs a
  title card and an end card. It is silent when the
  start's lag wasn't measured or the end card wasn't found. Known limit: the two ends are timed differently, so the line
  can come at about 0.05 s of visible drift. The video and its length are unchanged.

**Tests**
- **Tests that failed when full runs share a machine (SPB-232).** The input-lock tests no longer read the stand-in
  agent's answer before it is written (the file is written beside and renamed into place); stand-ins stop with their
  test and live at most 10 minutes. The video line-up test records up to three times when only its timing misses, under
  the same 0.05 s limit.
- **The video line-up test waits for other test runs (SPB-236).** Under load, Playwright's recorder puts the picture
  later in steps where the page changes (0.28–0.52 s after the title-card correction, with three other full runs going),
  and no single lag measurement can follow that. screen-demo-live's line-up test now waits up to 45 minutes, holding
  its lock, for other test runs on the machine to finish their files, and up to 5 minutes before each retry; past that
  it records anyway and says the result was recorded under load. The 0.05 s limit is unchanged, and videos are no
  longer. The screen-demo docs now say this about `capture: "playwright"` (the default screencast capture is not
  affected).
- **Test runs that share a machine (SPB-238, SPB-239, SPB-241).** The input-lock quote probe writes into its own
  temp folder per run; the side-by-side tests stop the processes they started before removing their temp folders, and
  retry that removal instead of failing on it; the stalled-window tests read the test window's info file until it
  parses instead of failing when it is still being written.

## 2.38.0 (2026-12-18)

**What a project must do:**
- Nothing to keep working.
- Optional: a project whose machine opens its app slowly can set `"launch": { "lockWaitMinutes": N }` (whole minutes,
  1 to 15; default 10) in `.claude/mendix-project.json`. Any other value is warned about and 10 is used.
- Timings that change, in case anything waits on them: a launch now waits up to 10 minutes (was 5) for Studio Pro to
  open the app; a second launch of the same Studio Pro version waits up to 30 minutes for the first (was 10; still 2
  under the input lock); revive's worst case grows to about 46 minutes (50 with `--model-service`, 48 for a hands-off
  run, about 52 for a hands-off run with the model service; was 36 / 40 / 38), and revive's reopen limit and session start's launch lock grow from 30 to 40 minutes.
- A review agent's memory note is now refused when the session runs from the Mendix checkout or a folder inside it
  (see Review agents). Run sessions from the workspace folder, as before.

**Opening Studio Pro**
- **The launcher waits longer for the app, and says why it stopped (SPB-227).** `open-studio-pro`, a hands-off run's
  `open-app.ps1`, `revive` and session start used to give up on the `.mpr.lock` after a fixed 5 minutes, counted from
  after the start; 11.17.0 on studio-box-2 once took about 6 minutes to open an app. The wait is now
  `launch.lockWaitMinutes` (default 10), counted from the launch. A success says how many seconds the lock took. A
  timeout says how long it waited and whether the Studio Pro this launch started is still running. A Studio Pro that
  stops before opening the app fails the launch about 30 s later instead of at the end of the wait; only a Studio Pro
  of the same program that wasn't running before the launch counts as this launch's. The port guard, the launch lock's
  wait and revive's and open-on-start's limits grew to fit (figures above), and the skills that quote them were updated (except `studio-pro-authoring/reference/scripts.md`, which still said a
  second launch waits 10 minutes; corrected on main after the release).
  - Known limit: a handover between Studio Pro processes with a gap longer than 30 s reads as a crash.
  - Known limit: session start still tells the session to ping MCP for up to 5 minutes, also when another launch is
    already running; that launch can now take up to about 26 minutes, so a session can give up on a launch that is
    still working (SPB-235; fixed in 2.39.0).

**Studio Pro's screen**
- **The sign-in look fails, not "no box", when Studio Pro isn't responding (SPB-224).** Before `vc_commit` / `vc_push`
  the suite looks for Studio Pro's Sign In box. A Studio Pro whose UI thread was blocked gave UI Automation empty
  answers, which read as "no sign-in box". The look now asks Windows whether any of Studio Pro's visible windows is not
  responding, before and after, without sending anything to Studio Pro, and a not-responding or exited Studio Pro gives
  a failed look (a warning; the step goes on, as for any failed look).
  - Known limits: a block that ends within the look can still read as no box if it started inside it or less than about
    5 s before it (the UI Automation client usually waits such a block out and answers correctly); one hung visible
    window among several gives failed though the box itself answers; a Studio Pro with no visible window yet gives absent.
- **UIA3 costed for Find-Uia, not adopted (SPB-225).** UI Automation's COM client has a per-search time limit, finds the
  same elements at the same speed, and needs no SDK, but moving to it means rewriting every caller and re-proving on
  11.12.6, 11.15.0 and 11.17.0. The findings are in `uia.ps1`'s limits comment.

**Workspace doctor**
- **An empty agent folder in a git checkout is shown, not warned (SPB-218).** In a checkout that is its own git repo, an
  agent settings folder with no file anywhere in it (such as the empty `.claude/agent-memory/<agent>/` Claude Code makes
  when a session runs from the checkout) is now an information line, since git can't commit an empty folder. The line
  says a file written there would ship, to run sessions from the workspace folder, and that the empty folder can be
  deleted. It warns again once a file appears. In an SVN checkout, or one with no repo of its own, it still warns. A
  very deep folder tree no longer stops the doctor.

**Review agents**
- **A review agent's memory note is refused from the checkout (SPB-218).** `guard-reviewers` now refuses the note when
  the session's folder is the Mendix checkout or a folder inside it (the nearest folder up holding the `.mpr`), where the
  note would be committed with the app. A project that keeps `.claude` in its checkout on purpose (`keepInCheckout`
  listing `.claude` or `.claude/agent-memory`, as Titan Time does) is not affected. The model reviewer's brief says so.
  - Known limits: paths are compared as text, so a keepInCheckout project reached through an 8.3 short name, a junction,
    or a nested checkout such as `apps/main` is refused; the checkout's own `.claude/mendix-project.json` is trusted
    without checking its checkout folder; a `keepInCheckout` that names only a folder below `.claude/agent-memory` is
    refused.

**Tests**
- **Tests that failed when two full runs share a machine (SPB-223).** uia-find's wait test allows for load and still
  fails on an extra pause. unelevated-start's late-start test runs a program under its own unique name, so another run's
  processes can't be counted, and the Get-StartedSince test's exit code no longer comes from its clean-up. screen-demo-live's
  tutorial records once more, from a clean folder, when its only failed check is an uncaptioned stretch. The
  screen-demo-live cross-run lock is rewritten every 60 s while a test holds it, so a long test can't lose it to another
  run, and the README explains that wait (30 minutes or more on a loaded box).
- New tests for the sign-in look against a blocked WPF window, the launch wait and its settings, the doctor's empty
  folders, and the reviewer guard from the checkout.

## 2.37.0 (2026-12-18)

**What a project must do:**
- Nothing to keep working.
- If `setup.mjs` now says REFUSED about `autonomous.app`, the kept id is a Windows device name (CON, NUL, COM1...),
  a path, or not a string. Re-run `setup.mjs --app <another id>`; the kept ports stay. This corrects 2.36.0's notes:
  "a re-run without `--app` keeps the old id" and "a kept `autonomous.app` isn't re-checked" no longer hold.
- `ds-smoke.mjs` output changes on every version; read the new lines before treating them as a regression:
  - a flow it used to pass can now be FLAG (a flow role that no user role holds, writing another module's entity), and
    a FLAG makes the run exit 1 where it exited 0;
  - a flow with entity access on and an UNKNOWN line prints CHECK instead of OK (still exit 0), so anything that reads
    the OK lines sees fewer of them;
  - a value option given with no value (`--mcp-port`, `--modules`, `--prefix`, `--version`, `--model-app`,
    `--checkout`) stops with USAGE, exit 2;
  - on 11.12.6, roles that come from another app stop it with WRONG APP, exit 2.

**Setup**
- **Setup refuses a kept app id the model service can't use (SPB-214).** `setup.mjs` checked only `--app`; a kept
  `autonomous.app` that was a device name was written back and refused later, at launch. Now it is refused at setup,
  with "nothing in the workspace was changed" and `--app <id>` named as the way out. A kept id that isn't a string
  (7, true, an object, a list) is refused the same way instead of crashing setup.

**Opening Studio Pro**
- **revive's "couldn't close" message says what to do (SPB-212).** When `revive.mjs --no-force` can't close Studio
  Pro it now says: answer Studio Pro's save prompt (Discard closes it; with no prompt showing, close it by hand), then
  run it again. The open-studio-pro skill quotes the new text.
- **The launch docs no longer overstate the normal-level start (SPB-215).** The open-studio-pro skill said the one-off
  task start "never blocks" a normal-level launcher such as the boxes' sign-in opener. It doesn't, unless it fell back
  to an elevated start (no session, the task not made or started, a `%`, the 30 s timeout), which the launch warns
  about. `Test-UserSignedIn`'s comment now says one thing for another user at the screen, and a test pins it.

**Studio Pro's screen**
- **Every UI read and search goes through the bounded helpers (SPB-118).** The shared helpers moved to one file,
  `uia.ps1`, used by the UI scripts. Committing, merging, saving, converting, private values and closing now
  report a Studio Pro that doesn't answer as a named timeout, instead of hanging or quietly missing an
  element. A search nested in another's filter no longer makes the outer one retry. Bringing Studio Pro to the front
  asks Windows which window is in front instead of UI Automation. A test pins that no script makes a raw search.
  - Known limits: UI Automation's client has no hard limit of its own, so a single call is only as bounded as it
    allows; a busy (not frozen) window can give empty answers rather than a timeout, so the sign-in check may report
    no box for a busy Studio Pro (SPB-224, open). Pattern reads (value, toggle, scroll) and a few pattern calls in `probe-background.ps1` and
    `save-app.ps1` are still direct, and `probe-background.ps1` keeps one UIA3 search of its own, which the test
    allows. The sign-in check still ends at its own 30 s limit, with "PowerShell didn't run" rather than a named
    UI Automation timeout.

**Building in the app**
- **ds-smoke checks project security on 11.12.6 (SPB-136).** 11.12.6's connection can't read
  `Security$ProjectSecurity`, so `ds-smoke.mjs` stopped there with NOT SUPPORTED. It now takes the user roles from
  Studio Pro's model service (`--model-app`, default `autonomous.app`; 10 s a request), else from the checkout on disk
  (`--checkout`; the last save, and it says so, and why the model service wasn't used). It stops with NOT SUPPORTED
  only when neither answers, naming why (2.28.0's "NOT SUPPORTED before reading any flow" on 11.12.6 no longer holds
  otherwise). Roles that name modules the connected app doesn't have stop it with
  WRONG APP. On every version, a flow role writing another module's entity that no user role holds is now FLAG, and a flow with an UNKNOWN line prints
  CHECK instead of OK. A value option given with no value is a USAGE error. A workspace opened through the suite with
  a `modelPort` uses the model service automatically.

**Hands-off runs**
- **Workspace trust keeps the config's layout (SPB-116).** The trust step writes `.claude.json` back in its own
  encoding (byte-order mark kept), line end (CRLF, LF or CR), indentation and ending, so a file Claude Code wrote
  comes back byte-for-byte apart from the workspace's entry. 2.27.0's "the rewrite isn't byte-for-byte (BOM, line
  endings)" no longer holds. Every tool matcher in `hooks.json` is now `*` or anchored round all of it, so a tool whose
  name only contains another's (such as `BashOutput`) no longer reaches its hook. This also applies to the
  outward-wording hook: a Confluence tool whose name only starts with a listed one (such as a `...V2`) is no longer
  checked; Jira-named tools still are.
  - Known limits (accepted; the README's *Workspace trust* section): an interactive window under a different
    `CLAUDE_CONFIG_DIR` may not see the trust; a writer that ignores the config's lock and writes in the microseconds
    between the step's last check and its rename has its change replaced; mixed line ends become the first kind.

**Screen demos**
- **A demo's title card is waited for until it is drawn (SPB-211).** In every capture mode the demo waits for the card
  to be drawn before timing it; with Playwright's recorder the cut is also placed by a lag measured at the card's own
  fade. So on a busy machine the video no longer opens on a blank page or mid-fade. Videos are never longer; when the
  card is drawn late, the cut starts later and the card's time in the video can be shorter. The run itself can take
  longer on a busy machine.

**Tests** (nothing for a project to do)
- The stale-lock tests hold up when two full runs share a machine: each run names its stand-in apps uniquely and only
  looks at its own stand-in Studio Pros (SPB-209). screen-demo-live's helpers test uses the library's own 8 s step
  limit (SPB-210). The hold age-out tests no longer fail once the real clock passes a fixed date (SPB-222). phase-exit's and
  screen-demo-live's timing checks hold up when two full runs share a machine (SPB-198; listed in 2.36.0's notes, but
  it shipped here). The
  repository's planning-tools tests no longer leave a PowerShell cache folder where they run (SPB-213).

## 2.36.0 (2026-12-18)

**What a project must do:**
- Nothing to keep working.
- If a project's `autonomous.app` is a Windows device name (CON, PRN, AUX, NUL, COM0-9, LPT0-9, alone, before a dot, or
  before spaces and a dot), Studio Pro launches with the model service and the token reader now refuse it, and
  `setup.mjs --app` refuses one. Re-run `setup.mjs --app <another id>`; a re-run without `--app` keeps the old id. A
  default id that would be one gets `-app` added.
- Optional, on a machine whose `mx.exe` isn't in `C:\Program Files\Mendix\<version>\modeler`: set `MENDIX_MX` to its
  full path, as a user environment variable so hands-off sessions see it. It changes only which mx the suite's scripts
  run; Studio Pro is still started from Program Files.
- 2.35.0's notes were corrected after its release, adding two optional steps (sign in once in Studio Pro with "Keep me
  signed in"; re-run `setup.mjs` so other workspaces' setups see this one): see 2.35.0.

**Opening Studio Pro**
- **From an elevated session, Studio Pro opens at normal level (SPB-206).** Claude Code sessions on the studio boxes
  run elevated, so a Studio Pro an agent opened was elevated too, and a normal-level launcher (the boxes' sign-in
  opener, an unelevated shell) then refused to open another beside it. The launchers now have Task Scheduler run
  Studio Pro itself as a one-off task at this user's normal level, and remove the task once it has run. Studio Pro
  starts in the launcher's current folder, as before, with the user's own environment: variables the launcher set
  aren't passed on. A task a killed launcher left is removed on the next launch.
  - It falls back to the old elevated start, with a warning (and then still blocks a normal-level launcher), when this
    user has no session on the machine (signed in over SSH only), when the task can't be made or started, when a `%`
    is in the program, arguments or folder (Task Scheduler would expand it), or when the task doesn't run within 30 s.
  - If the task runs but Studio Pro fails to start from it, the launch stops with that error and doesn't retry
    elevated. If Studio Pro starts within 8 s after the launch stopped waiting, the launch stops, names its pid and
    doesn't start a second copy; one that starts later than that isn't seen.
  - Known limit: with another user at the screen, the check may not tell, and then waits the 30 s before falling back.
  - **Where the token is.** No PowerShell runs on this route, so no PowerShell command line or log carries the
    arguments or the model-service token. Under Windows' default audit settings no event log records them; an audit
    policy that logs task creation (Security 4698) or process command lines (4688) would. The arguments sit in the
    task's definition until Studio Pro is running, then the task is removed. As before, the token is on Studio Pro's
    own command line while it runs; now that Studio Pro runs at normal level, any process of this user can read it,
    not only elevated ones.
  - The "version can't be read" refusal now says the Studio Pro runs elevated or as another user, and how to fix it.
  - Proven live on studio-box-2, through the planning tools' opener (which uses the same start): the throwaway opened
    at Medium level from an elevated session. Its token was in none of the System, Application or Security logs (which
    reached back past the launch), nor in the Tasks folder. The Task Scheduler log is off on that box; the PowerShell
    logs had rolled over by the time they were searched, and no PowerShell runs on this route.
- **Windows device names are refused as model-service app names (SPB-122)** by the launchers and the token reader, by
  `setup.mjs --app`, and in the record `--off` keeps; a kept `autonomous.app` isn't re-checked by setup.

**Hands-off runs**
- **Re-running `setup.mjs` keeps every `autonomous` setting it doesn't write itself (SPB-195),** such as `reviewLink`
  and `runConfiguration`; before, a re-run dropped them. When setup moves the review port, a `reviewLink` naming the
  old port (with or without `http://`) is removed, with a note, so links follow the new port; one naming another port
  (a forward) is kept, with a note to check it.
- **Setup tidies the machine's workspace list (SPB-196).** While it holds the machine's setup lock, `setup.mjs` removes
  entries in `%LOCALAPPDATA%\mendix-agentic\workspaces` whose folder no longer exists, and keeps entries on a drive or
  share that isn't there right now or can't be read. A running setup keeps its lock fresh while it reads and tidies the
  list, and on Windows a lock briefly locked while it changes hands is waited for, not run without.
- **`MENDIX_MX` (SPB-113).** Every suite script that runs `mx.exe` (Gate 5's `gate-result.mjs`, `commit.mjs`,
  `merge.mjs`, `restructure.mjs`, `set-run-config.mjs`, `run-app.ps1`) uses the one `MENDIX_MX` names when it is set:
  a full path to `mx.exe`, or a bare name found on PATH. Blank counts as unset and surrounding quotes are dropped; a
  relative path, or a `.cmd` or `.bat` shim, is refused, saying so; `gate-result` and `commit` print `mx: <path> (from
  MENDIX_MX)`. An mx that can't run is reported plainly: a red Gate 5, a refused commit, or, when the mx is missing or
  a shim, a merge refused before it starts (one that exists but won't run is caught by the merge's mx check after the
  merge). lint-toolkit's validate-project.md names it too. `run.md` now says what the unit tests cost at Gate 5: they
  share its one app start (about 40 s to 2 min in earlier runs, plus 6-23 s of tests), and a fix after they ran means
  another start.
- Docs (SPB-207): the setup notes now say a running setup keeps its lock fresh, so a lock over a minute old is almost
  always one a killed setup left and is taken over at once (the exception: one step over a minute, such as a hung
  share); only a younger lock is waited for, up to 30 s. Gate 5's notes no longer say "moved up a tier: logic" slips
  through the tier check; it is refused.

**Restructuring modules (SPB-128)**
- `restructure.mjs` refuses a module name whose themesource folder wouldn't sit directly inside `themesource/`, such
  as `..`.
- **Old themesource holds are cleaned up.** Each `plan` and `apply` removes, from `.claude/state/`, the themesource hold
  of an apply that was kept, 30 days after it finished, and records it in the plan (`holdAgedOut`), so a later `undo`
  says why the folder can't come back. A hold with no files left goes at any age, unless its plan's undo is running or
  stopped short (`undoOutcome`, which `undo` now records), or it changed in the last hour. A hold with files is never
  removed when its apply never finished, was rolled back with a failed undo, or holds a folder set aside at undo. A
  library caller's hold in the system temp folder goes after the same 30 days. A plan saved outside `.claude/state`
  with `--out` keeps its hold.

**Docs**
- The open-studio-pro skill says what to do when `revive.mjs --no-force` can't close Studio Pro, and quotes revive's
  message: usually its save prompt is showing; Discard closed Studio Pro by itself (proven on 11.12.6), Save is
  expected to but wasn't tried, Cancel leaves it open; with no prompt showing, Josh finishes and closes it himself;
  then run `--no-force` again (SPB-139).
- The studio-pro-authoring reference says that on 11.12.6 `ped_create_document`'s schema marks `documentContent`
  required for every document, so send it, and that an enumeration value's caption is a plain string, with the refusal
  text for a `Texts$Text` (SPB-129).
- The release steps in the README run the starter's and `planning/tools`' tests as well as the suite's (SPB-131).

## 2.35.0 (2026-12-17)

**What a project must do:**
- Nothing to keep working.
- If the workspace doctor now warns that another workspace on the machine uses your review port, change the clashing
  port it names in one of the two workspaces' `.claude/mendix-project.json` (usually `autonomous.reviewPort`). A
  leftover proof copy with the original's ports counts; retire it or re-port it.
- Optional: for an existing workspace in another folder to be seen by other workspaces' setups, re-run `setup.mjs` in
  it (it keeps its ids and ports) or start its review page server once.
- A Windows user with no saved Studio Pro version-control sign-in still stops every Studio Pro commit, pull and push at
  the Sign In box (now cancelled and reported, below). Sign in once in Studio Pro with "Keep me signed in".
- A Gate 5 tier line that says cosmetic must not use words starting "logic" or "risk" (not even "no logic"); write what
  was touched instead ("cosmetic — captions only").

**Hands-off runs**
- **A mixed tier no longer skips the logic tests (SPB-112).** Gate 5's `--no-logic` refuses a tier line that starts
  cosmetic but names logic or risk anywhere ("cosmetic / logic", "cosmetic, then logic after the fix", "cosmetic — no
  logic touched"), in the plan's `**Tier:**` line or the decisions file. Full-width letters count, and so do
  "tiered", "retier" and "re-tiered" lines in the decisions file. A note about the app's own tiers or risk scores
  ("pricing tier page", "Risk Score caption") doesn't, unless the line starts with "Tier" or "Tiers" (always read as a
  tier label). The refusal asks for a rewording; the plan template, Gate 3 and the reviewer's TIER line say how; the
  cosmetic tier is now described as "nothing that changes behaviour, data, …". Known limits: look-alike letters from
  other alphabets and ones NFKC doesn't map (small capitals, "ª"), and a mixed tier that names no logic word.
- **Review ports stay apart across a machine (SPB-140, SPB-148).** `setup.mjs` and the review page server list each
  workspace in `%LOCALAPPDATA%\mendix-agentic\workspaces` (its path only). Setup moves a default app id or port on
  from any listed workspace, not only the ones beside it, and setups on one machine take turns, so two at once can't
  share a port. A workspace listed under another spelling of its path counts as itself. The workspace doctor warns
  when another known workspace's review port is this one's review, MCP or model port. A setup killed mid-run leaves
  its lock. A later setup takes over a lock older than a minute at once; while it is younger, the setup waits up to
  30 s and then runs without it, with a note. Delete `%LOCALAPPDATA%\mendix-agentic\workspaces\setup.lock` to skip
  the wait. Known limit: a workspace in another folder that has run neither setup nor a hands-off run since this release isn't seen until it does.

**Studio Pro 11.12.x reads**
- **The last direct depth reads go through `readDocument` (SPB-135).** `find-affected-tests.mjs`, the probes' reads
  (`probe-readonly.mjs`, `probe-writes.mjs`) and `app-run.mjs`'s configured-port fallback read path by path where the
  connection refuses `depth`. Shown read-only on the 11.12.6 throwaway for find-affected-tests, the navigation read and
  probe-writes' entity-access read-back; the probes still print the connection's refusal first. On 11.12.6, project
  settings, project security and module security still answer "Unknown document type", and `app-run.mjs` still stops
  at `NO HANDLER` before it reaches the fallback, so that read wasn't run live. A read whose answer is an error now fails with Studio
  Pro's own words instead of carrying on with nothing; `find-affected-tests` warns when a test flow is deeper than it
  read, and stops with exit 2 (`NO CONNECTION`, or a flow it can't read) instead of reporting "no test mentions it".
- **`mf-build --compare` with nothing on the port exits 2 with one `NO CONNECTION` line (SPB-133),** not exit 1, which
  read as "differences found".

**Opening Studio Pro**
- **A lock left by a crash or power loss no longer stops a launch (SPB-120).** When the app's `.mpr.lock` names a
  process that isn't running or isn't Studio Pro, or is empty or zero-filled, the launchers print `stale lock:
  removed …` and delete it just before starting; 11.12.6 could otherwise stop with "Oops! Access is denied". When it
  can't be told (an unreadable lock, one that names no process, a running Studio Pro whose command line names an
  `.mpr` of the app's file name, or hides it), the launch refuses with "<app> may be open: …" and deletes nothing.
  Windows' process list is asked for up to about 30 s first. The dry run says when it would remove one.

**Version control through Studio Pro**
- **A cancelled sign-in no longer leaves Studio Pro's windows open silently, or reads as "nothing done" when it can't
  be sure (SPB-150).** When Studio Pro has no saved version-control sign-in, a commit, merge or revert that meets the Sign In
  box before anything is done cancels it and the windows Studio Pro opens after it anyway. Once a step is under way (a
  push, a pull, a combine, or after the commit button), only the box is cancelled: Studio Pro's own Commit,
  Committing, Pushing, Pull and Rebase complete windows are never pressed mid-operation. A commit is then waited out
  (up to 3 minutes) and what happened is read from git; a Commit window still open then fails as "didn't finish", and
  the message says to check `git log` and the server before running it again. A Warning is never closed this way. Any window still open afterwards
  is named. A window that kept coming back, Studio Pro not answering, or Studio Pro closing is reported as possibly
  still open, never as clean. Known limit: a window that opens more than 15 s after the last one isn't seen. Proven on
  stand-in windows; live, only the Commit-window path on 11.12.6. Studio Pro's "Commit locally" was confirmed not to
  push on 11.12.6: four local commits over five rounds (the fifth, with an empty message, committed nothing), one of
  them through the suite's own `sp-merge.ps1` on a proof copy that cancels the Sign In box; the message is kept
  exactly.

**Corrections to earlier notes:** 2.28.0 said `app-run.mjs`, `find-affected-tests.mjs` and the probes are refused on
11.12.6: `find-affected-tests.mjs` and the probes' reads no longer fail on its `depth` refusal; `app-run.mjs` still
stops at `NO HANDLER` on 11.12.x. 2.34.2's notes on SPB-190: its connected commit, pull and push were checked on 11.12.6 through a proof copy that cancels
the Sign In box; on 11.12.2 push and pull worked the same way, commit wasn't shown (this machine's 11.12.2 JDK
setting), and neither was a save of a truly unsaved change. 11.15 and 11.17 weren't checked.

## 2.34.2 (2026-12-17)

**What a project must do:** nothing.

- **A dropped Remote Desktop connection is named as the reason (SPB-190).** Studio Pro's menus can't open in a disconnected
  Windows session, and the suite reported that as `Version Control > Commit* not found`. A commit, pull, push or save now
  stops at once with `DISCONNECTED` and what to do, before doing anything. On 11.17 a commit or push
  that goes over the connection isn't stopped (not tried without a desktop); a pull, or a commit when the server is
  ahead, uses the window and is.
- **A save that couldn't be tried is never "carry on".** It says `NOT SAVED`, and the after-write note keeps naming the writes.
- **Keys and clicks refuse on a locked screen** with `LOCKED`. Commit, pull, push and save open their menus without
  either, so they are still tried there (a menu worked locked on 11.12.6). Starting or stopping the app needs Studio Pro
  in front, so it refuses.
- **A menu that doesn't open says so**; "not found" now means the item really isn't there.

## 2.34.1 (2026-12-15)

**What a project must do:** nothing.

- **Colours are exact again.** 2.34.0's colour conversion rounded white to a faint green (Y 234, U and V 127) in every
  MP4, reel and trimmed MP4. It now rounds accurately, and a test holds white at Y 235, U and V 128. Found on the
  Titan Time invoice-month video recorded again with 2.34.0.

## 2.34.0 (2026-12-15)

**What a project must do:**
- Nothing to keep working. Production can now be recorded only if the project turns it on with
  `screenDemo.deployed.production: true`; it is then always look only. Without it, an address or environment that
  reads as production (`prod`, `production`, `prd`, `live`, or the app's own `.mendixcloud.com` address) is refused, as before.
- A project that wants names checked on production lists them in `screenDemo.mustNotAppear`.

**`screen-demo` is safer, steadier and sharper, and never makes a video longer (SPB-167: SPB-168..178, SPB-185).**
- **Every run signs out.** A sign-in counts the moment the credentials are sent, so an app error right after it, a
  run over its time limit, or Ctrl-C still signs out and runs the teardown. A stopped run stops acting.
- **Look only holds on Mendix 10 and 11.** On a deployed environment, an account that isn't a change account can't
  save: the client's commits and deletes and offline syncs are refused before they leave the browser, and so is an
  unnamed microflow call that no step started or that typing started. Typing, picks and radio buttons are checked
  like clicks. A bare Close or Cancel goes ahead; "Close ticket" doesn't; Approved, Paid and other word forms are
  caught. What a microflow does on the server can't be seen from the browser, so the words on the control still guard it.
- **Name checks only on production.** On local, dev and test nothing is checked or flagged: it is test data. On
  production, `mustNotAppear` is checked over text, input values, titles and labels, and a match means no MP4.
  Masks (demos and tutorials only, never proof) now also cover the tab, inputs, tooltips, alt text and the page title.
- **Nothing is lost.** Trimming refuses a range past the video's end and keeps the format; a re-run sets the last
  run's files aside and puts them back if it saves no video; a sign-in that can't be cut out means no MP4.
- **Sharper and smaller.** Video is captured from the browser's own frames (`capture: "playwright"` keeps the old
  recorder). WebMs are about a third of their old size. MP4s get a cover picture and their subtitles and chapters
  inside; reels and side-by-sides keep Titan's colours and fill the frame; GIFs are capped at 8 MB and play once.
- **Still stretches are sped up** in the MP4, never a caption's reading time (`speedUp: false` keeps them).
- **Fails fast and says why.** A missing control fails within its 8 s limit, naming the step; an app error names the
  step it came in; a bad `hide` selector is skipped and named. The check fails a stretch of over 6 s with actions and
  no caption, ends a caption when the page changes, and caps a caption's hold at 6 s.
- **The instructions work as written.** Every example runs, none saves on dev, and there's a before-and-after recipe.
  Review pages carry the subtitle file beside each video.

## 2.33.0 (2026-12-15)

**What a project must do:**
- Nothing to keep working. To keep test names and clutter out of demos and tutorials, set `screenDemo.hide` (selectors)
  and `screenDemo.mask` (`{ "<text>": "<shown instead>" }`) in `.claude/mendix-project.json`.
- The first MP4, GIF or reel installs a full ffmpeg (`ffmpeg-static@5`, about 81 MB) into the suite's Playwright folder.

**`screen-demo` makes tutorials and feature demos, not only proof (SPB-155..164).**
- **Three kinds.** `kind: "proof"` (the default, as before: private, under `recordings\<project>\<ticket>\`),
  `"demo"` for a client or sprint review and `"tutorial"` for the people who use the app. Demos and tutorials need no
  ticket, save under `Desktop\artifacts\demos\` or `tutorials\<project>\`, and get a title and an end card and an
  `.mp4` copy.
- **Larger, sharper video.** Demos record at 1920x1080 with the app at 125 %, tutorials at 150 %; `device: "phone"` or
  `"tablet"` records the narrow layout. The cut keeps the recording's quality (it used to blur text).
- **The viewer sees what is clicked.** A drawn pointer glides to each control and marks the click; `hover()`,
  `highlight()` (with a spotlight) and `zoom()` show a control without clicking it.
- **Captions stay out of the way.** They move to the top when the control is low on the screen, clear themselves when
  the screen changes, and stay up as long as it takes to read them. `step()` numbers the steps. Each video gets a
  subtitle file, chapters, and a step list with a still for each step.
- **Test data stays off camera.** `hide` and `mask` (project settings or per video), `setup`/`teardown` to make and
  remove demo data with no video, and an `ON SCREEN` line listing the test-looking names and addresses still seen.
- **Every video is checked.** It's read back after it's saved: a blank or sign-in opening, a still stretch of 8 s or
  more, a video over its kind's length, a missing title, each one named. A contact sheet with one still per caption
  goes beside it.
- **Fails fast and tidies up.** A step that can't find its widget fails in 8 s (it was 30 s) and names it; only
  visible widgets match; the app's error box or a failed server call stops the run (`APP ERROR`); `type()` commits
  the value; `ok()` returns at once when no box is open; `pick(..., { exact: true })`; the whole run has a time limit
  and signs out on Ctrl-C. `startDemo({ record: false })` and `probe()` look at a screen without leaving a video.
- **The app drawn larger keeps its menus in place.** Under the page zoom, a menu the app places itself (Mendix's combo
  box) is moved back under its box.
- **An old copy of the library is named.** A script that imports an older installed version's `demo-lib.mjs` gets an
  `OLD LIBRARY` line.
- **Joining and formats.** `reel.mjs` joins videos (its own list or a `deployment-summary` spec) into one MP4 with a
  card before each, and makes a before-and-after video, one after the other or side by side. `export.mjs` makes an MP4
  or a GIF of any recording.
- `deployment-summary` records with the demo kind, can record the deployed environment, and can join every ticket's
  video into one release video beside the page (`reel.mjs`; the page itself doesn't link it); its page plays `.mp4`
  files. `role-screens.mjs` no longer leaves a video behind.
- Tested against a stand-in Mendix page (`test/fixtures/screen-demo-app`) in the suite's Chromium; those tests skip
  when Playwright isn't installed.

## 2.32.0 (2026-12-11)

**What a project must do:**
- Nothing. Projects on 11.12 and 11.15 see no change.

**On Studio Pro 11.17 and later, Claude commits and pushes by calling Studio Pro directly (SPB-153).** Claude now
calls the connection's `vc_commit` and then `vc_push` itself. Before, it ran `vc.mjs`, which made the same calls.
Before each call, the handler guard runs the checks `vc.mjs` makes:
- the message (no dash first, nothing `outward.forbid` bans)
- a branch Josh's latest message names must be the one checked out
- no agent files among the changes
- the branch is on the server, the server can be reached, and it has nothing the branch lacks
- a push has something to push
- Studio Pro isn't showing its sign-in box

A failed check is a deny with the reason, and nothing is sent. After each call, `after-vc.mjs` reads git and tells
Claude whether the commit was made (with Studio Pro's note) and whether the push reached the server. A call that
timed out is reported as "may still land, never send it again".
- **The server has newer work:** the direct call is denied and points to `vc.mjs commit` / `vc.mjs pull`, which
  combine through Studio Pro. Pull, switch and new branch always go through `vc.mjs`.
- **Unchanged:** 11.12 and 11.15 (direct calls still denied; `vc.mjs` as before), hands-off runs (`commit.mjs`),
  and subagents (no commits).
- Proven on an Ameristar 11.17 copy through the real hooks. `vc_commit` took 28.5 s there, close to the connection's
  30 s limit; a timeout is reported as above.
- Josh's-message reading moved from `guard-vc.mjs` into `lib/vc-words.mjs`, shared by both guards; no change in
  behaviour.

## 2.31.0 (2026-12-11)

**What a project must do:**
- Nothing.

**Demo videos open where the demo starts, not on the sign-in page (SPB-151).** `screen-demo` notes when the first
sign-in finishes and, once the video is saved, cuts everything before it, so the video opens on the first screen after
signing in with that sign-in's caption already showing; which account signed in isn't shown. On a Titan Time recording
that was the first 8 of 68 seconds. A later sign-in (switching people) stays in. `d.mark()` starts the video somewhere
else; `startDemo({ cutSignIn: false })` keeps the sign-in. The cut re-encodes with the ffmpeg Playwright installs
(12 seconds for a 70-second video on an idle laptop, longer under load; the cut video is somewhat larger) so it
lands on the exact frame; if it fails, the uncut video is kept and
`finish()` prints a `NOT CUT` line. `scripts/trim.mjs <video.webm> <seconds>` cuts one by hand.

## 2.30.0 (2026-12-11)

**What a project must do:**
- **On 11.12.2 (DataConnect, Purchasing, WebCoQuote): leave a retrieve's range out of an mf-build spec** (or use
  `first: true`) and set the range in Studio Pro afterwards. mf-build now refuses a spec with a ranged retrieve there.
- Nothing else.

**mf-build is proven on 11.12.2 (SPB-134).** Tried on `tt-proof`, two things were wrong there:
- Positions sent as x/y were ignored, and every object landed at 0,0. 11.12.2 now gets `relativeMiddlePoint`, as 11.12.6 does.
- 11.12.2's connection can't set a retrieve's range: it refuses to replace the "all objects" range a retrieve starts
  with, and drops a range given at creation. A spec with a ranged retrieve, anywhere including split branches, now
  stops with `CAN'T BUILD on 11.12.2`, exit 2, before anything is written. `--compare` still runs.

Every other step kind, a non-Void return and SPB-099's queued-call check are proven on 11.12.2, with `mx check` 0 errors.
On another 11.12.x (not .2 or .6) a ranged retrieve builds with a NOTE that the range is unproven there.

**save-app.ps1's File > Save All is proven on 11.12.2 with a really unsaved change (SPB-077).** On 11.12.2, Save All is
enabled only while something is unsaved. Comment change only; the Ctrl+S fallback stays.

## 2.29.0 (2026-12-11)

**What a project must do:**
- **Two workspaces on 11.12.6 or 11.15.0 that may be open together need different `mcpPort`s and model ports**, as on
  11.17.0. Every launch, the dry run included, warns when another workspace this Studio Pro version has already opened
  has the same `mcpPort`; nothing warns about a shared model port until the other app is open.
- **Two checkouts of the same app on 11.12.6 or 11.15.0 that may be open together also need different
  `autonomous.app` names** (and so different model-service tokens) if both start the model service; otherwise the
  second launch is refused while the first is open.
- Nothing else.

**Two Studio Pros of 11.12.6 or 11.15.0 can be open at once (SPB-093), as on 11.17.0.** On these versions, as on
11.17.0, a running Studio Pro doesn't follow a port another launch writes to the version's shared setting. So the
suite's launchers (`/open-studio-pro`, a hands-off run's `open-app.ps1`, session start, and `revive.mjs`) no longer
refuse because another Studio Pro of the same version is open. Each launch still takes the version's launch lock; new
on these versions, it holds the port guard until its Studio Pro has read the port, then proves the port is served by
the Studio Pro it just started (`WRONG`, or `UNPROVEN` when Windows' listener table can't be read; both stop the
launch) and reports any other Studio Pro of the version whose port moved (`MOVED`, a warning). More than two isn't
refused but wasn't tried.
- Still refused on every version: the same app open twice, a Studio Pro whose version can't be read, the MCP port
  already listening, and less than 1.5 GB of memory free (checked before the launch and again inside the lock, not
  while Studio Pro runs). On a side-by-side version, a launch that starts the model service is also refused while
  another checkout of the same app serves that app's model-service token.
- **Session start** on these versions locks per workspace, not per version: a second session starting at the same
  moment is told another launch of the app is already running and to run `/open-studio-pro` once it's done.
- **`revive.mjs`** no longer refuses a reopen because another Studio Pro of the version is open. New and stricter: when
  the port shows as held by Windows' HTTP listener (pid 4), it reopens only if the listener table names the hung Studio
  Pro, so a revive that used to go ahead can now refuse.
- Every launch on these versions reads `%LOCALAPPDATA%\Mendix\Settings.sqlite` read-only to find the workspaces the
  version knows (for the shared-port warning; skipped if it can't be read). The dry run shows the side-by-side steps.
- Proven with `/open-studio-pro` on two copies each of an Ameristar Orion X proof app (11.15.0) and the suite's
  throwaway (11.12.6): both open at once, each on its own MCP and model port; Preferences OK in one moved neither;
  closing either left the other answering; a joint launch took turns through the lock and both came up proven; a dry
  run of a copy that was already open refused it. The port guard never had to put a port back in those runs; it was
  checked against a copy of 11.15.0's real settings row. Not run on these versions: the hands-off launcher
  (`open-app.ps1`, with `--enable-automation-mode`), the session-start launch, a `revive.mjs` reopen, and the refusal
  when two checkouts share one model-service token; those follow the same switch and are tested with fakes only.
  11.12.2 is not side by side.
- Known limit, as on 11.17.0: a preference changed by hand in one Studio Pro can be lost when another of the same
  version closes later, since each writes its whole settings row back. The next launch sets the port again.
- Openers outside the suite keep their own rules: one that closes other Studio Pros of the version, or writes the port
  without the version's launch lock (studio-box's Titan Time sign-in opener does both, SPB-144), will close a
  side-by-side one or race a suite launch.

## 2.28.0 (2026-12-11)

**What a project must do:**
- **To build a spec with a queued call through `mf-build.mjs`, have Studio Pro open on the app and its port known**
  (`--mcp-port`, else the workspace's `mcpPort`), for any build of such a spec, printed or with `--out`
  (`outline.json`/`ops.json`), and on 11.17 both `create.lisp` and `--update` (SPB-099). Without them it stops with
  exit 2 (`NO PORT` / `NO CONNECTION`) and writes nothing. A spec with no queued call needs nothing new; `--compare`
  doesn't make this check.
- **Re-running `autonomous/scripts/setup.mjs` can now refuse where it used to write** (SPB-097): a given `--app` that can't
  name a token file (letters, digits, `-`, `_`, `.`, spaces; no `..`), or that a workspace beside this one or another
  app's model-service token already uses; a given `--model-port`/`--review-port` that equals this workspace's `mcpPort`
  or its other port, a reserved port (8080, 8090, the project's `reservedPorts`), or a port a neighbour or a token
  uses; and a kept `autonomous.modelPort`/`reviewPort` that clashes with this workspace's own ports.
  Each refusal is `REFUSED: ...` with nothing changed; give another value. A kept `app` or port shared with a
  neighbour is only noted. Projects that don't re-run it: nothing.
- Nothing else. `mendix-starter` 2.3.0 needs this version (it runs `setup-approval.mjs` and
  `revive.mjs --model-service`/`--no-force`; an older suite ignores `--no-force` and would force-stop Studio Pro).

**`mf-build.mjs` refuses a queued call that can't run on a queue (SPB-099).** With a queued call anywhere in the spec
(split branches included), mf-build reads each called microflow's `/microflowReturnType` over the connection
(read-only, by path) before writing any payload, and refuses with exit 2, `REFUSED ...` lines and "Nothing written."
when the called microflow returns a value ("returns an Integer; only a microflow that returns Nothing can run on a
task queue (Studio Pro: CE7033)"), can't be read, or has a return type it can't read; or when the queued call has an
`out`. A queued call to a microflow that returns Nothing builds as before. Java action calls aren't built by
mf-build, so CE7038 isn't checked here (`jobs.mjs queue-use` still checks it). Proven live on 11.12.6 (throwaway)
and 11.15.0 (an Ameristar Orion X copy): the Integer-returning call refused with nothing written, the Nothing one
built, `mx check` 0 errors. **Unproven on 11.12.2** (so a queued call through mf-build is unproven there again,
though SPB-055 proved its payload) and, end to end, on 11.17 (there the return type is read from the whole document
through the script connection, a shape seen only in a fixture).

**mf-build's step kinds proven on 11.12.6 and 11.15.0 (SPB-056).** Every step kind (var, create, change with refresh,
commit with and without events, retrieve by XPath with range and two sorts, retrieve first, retrieve by association,
count, log with level and arguments, call with `out`, set, queued call with a fixed retry, report, assert, a split
ending in an end with a value, a split that merges, delete), Integer and Object parameters, and Integer and Boolean
returns were sent over the connection on the 11.12.6 throwaway and an 11.15.0 Ameristar copy: `mx check` 0 errors and
`--compare` matched every flow (`ZZ056_All`: 27 objects, 25 flows, 29 operations in 3 calls). What that changed:
- **Positions on 11.12.6.** 11.12.6 ignores `x`/`y` and put every object at 0,0; mf-build now sends
  `relativeMiddlePoint: {x, y}` when the version (`--version`, else `studioProVersion`) is 11.12.6, a build-numbered
  11.12.6 included. Every other version keeps `x`/`y`. On any other 11.12.x it prints a stderr `NOTE` that positions
  go as `x`/`y` there unproven, and to run `--compare` after the create.
- **Reads on 11.12.x.** 11.12.6's `ped_read_document` refuses `depth`. `lib/mcp.mjs` `readDocument` now falls back to
  reading path by path, level by level, up to 25 paths a call, answers matched by path (a dropped answer is an
  error), within 120 s (2000 calls as a backstop), then a `ReadBudgetError`; the refusal is remembered per
  connection. This is the read `mf-build --compare`, `ds-smoke.mjs` and `access-rules.mjs` use; `access-rules.mjs`
  plan and check ran read-only and clean on 11.12.6. Live on 11.12.6: 4 to 14 calls per flow or domain model. New
  `readProperties` reads chosen paths (on 11.17, looked up in a read at depth 3).
- **`--compare`** prints `READ ... N call(s)` when it read path by path; reads by path what a deep read left out (on
  11.15 a variable's Integer type and a create's `commit: "No"`; a position missing from the read), counting one it
  still can't read as a difference; matches 11.12.6's read-back shapes (`DataTypes$IntegerType`,
  `AssociationRetrieveSource`); and stops with exit 2 `NOT READABLE` when those re-reads fail.
- **`ds-smoke.mjs`** now exits 2 rather than guessing: `READ FAILED` for project security, a domain model (only the
  read's own `Could not find '<module>'` still counts as "no domain model", giving UNKNOWN as before) or a flow it
  can't read; and on 11.12.6, whose connection answers "Unknown document type" for `Security$ProjectSecurity`,
  `NOT SUPPORTED` before reading any flow (naming the version from the new `--version` or the workspace). Before, it
  crashed there.
- **11.12.2 is not proven** for any of this (tt-proof wasn't on studio-box); check the reply text and run `mx check`
  after `save-app.ps1` there. The round-3 review fixes to `lib/mcp.mjs`, `--compare` and `ds-smoke.mjs` (path-matched
  answers, the time budget, `NOT READABLE`, the stricter "no domain model") were tested with fakes only. Other scripts
  that send `depth` straight to `ped_read_document` (`app-run.mjs`, `find-affected-tests.mjs`, `probe-*.mjs`) are
  still refused on 11.12.6.

**A new app's setup can write through the model service (SPB-097).** For `mendix-starter`'s setup, which skips the
gates:
- **`autonomous/scripts/setup-approval.mjs start|end|status`** records setup's own write approval in
  `.claude/state/setup-approval.json`. While it holds, `writeGate()` passes for every write through the model
  service (`model.mjs`, so `jobs`, `restructure`, `security`, `settings`, `layout`, `nanoflow`, `json`; and
  `convert.mjs`), and `gate.mjs 3` reports it as `setup`. It counts only in a session Josh drives (never with
  `MENDIX_AUTONOMOUS_RUN`), only for the workspace's own `autonomous.app`, only while `work/setup.md` is a file and no
  ticket work exists (a Gate 1 record, a plan in `work/plans`, a current ticket, a non-blank `MENDIX_TICKET`), for at
  most 24 hours from its last `start`, and never after `end`. `start` refuses in a hands-off run, without `work/setup.md` (a
  file), once ticket work exists, after `end`, and over a record that doesn't read; an expired or other-app record is
  replaced with a fresh 24 hours for this app. `end` creates `.claude/state/setup-approval.ended`, which `start` and the gate check
  first, so an end racing a start still wins; if it can't make that file it says the approval is NOT ended and what to
  do by hand. A malformed, future-dated or other-app record counts for nothing. Exit 0 done/open, 1 refused/closed.
  In a setup workspace the write gate's refusal now says to run `setup-approval.mjs start`, or after `end` that setup's
  approval has ended for good and Gate 1 applies. Known limits: like the Gate 1 record, it is a file a session could
  write by hand; and nothing but `work/setup.md` ties `start` to the starter, so any workspace with that file and no
  ticket work yet (a starter workspace that kept its ledger, say) can open all model writes for 24 hours with it.
- **`revive.mjs --model-service`**: answering also means the model service answers (the app's token, on
  `autonomous.modelPort`, listing modules; asked 3 times, 20 s apart). When MCP answers but the service doesn't,
  Studio Pro is closed and reopened through the suite, which starts it, but only when the app check (lock and port)
  proves the answering Studio Pro is this app's; otherwise it refuses. A token for another port counts as not answering. If the service
  still doesn't answer after the reopen, exit 1. Exit 2 with no `autonomous.app`, or a `modelPort` that isn't a whole
  number.
- **`revive.mjs --no-force`**: close politely only. A Studio Pro still open after 20 s is left as it is: revive says it
  didn't close, that nothing was force-stopped or reopened, and to hand it to Josh (exit 1).
- **`setup.mjs` picks ids and ports that don't collide** (new `setup-ids.mjs`): a default app id or port already used by
  a workspace beside this one (read through the settings reader, or by its text when that fails) or by another app's
  model-service token moves on to the next free one (`orion-x-2`, the next port), listed under `notes:`. `--off` keeps
  the id and ports in `.claude/state/autonomous-app` (with the workspace's full path), so switching on again keeps
  them; a copy elsewhere takes nothing from it. Known limit: a workspace not beside this one is seen only through its
  token file.
- `autonomous/reference/tools.md` describes setup's approval, how to end it by hand, and to check `status` says closed.
- Docs: `open-studio-pro` and `revive.mjs` now give revive's worst case as computed (`reviveWorstCaseS`): about 36
  minutes, 40 with `--model-service`, plus 2 for a hands-off run's own close (they said about 15, and 9.5). Usually a
  few minutes.
- Proven with fakes and temp folders only (setup-approval 9, setup-ids 9, revive 10 new of 18 tests; mf-build 15 new; suite regression passing).
  **Proven live on the 11.12.6 throwaway:** a Studio Pro opened by hand (MCP only) was closed politely and reopened by
  `--model-service`, which then answered; `--no-force` against an unsaved edit left it open (its own save prompt
  showing) and reopened nothing, exit 1; under `start`, `jobs.mjs event-new`, `restructure` move and `show event` put
  the event in `Core/997. Scheduled Events` with `mx check` 0 errors; after `end` both `event-new` and `start` were
  refused. A Studio Pro left open by `--no-force` closes as soon as Josh answers its save prompt.

## 2.27.0 (2026-12-11)

**What a project must do:**
- **Unit tests for hands-off runs (SPB-106).** A hands-off run whose change has logic now needs a clean unit-test run
  recorded after Gate 4's result, or it parks at Gate 5. So the app needs the Unit Testing module, its remote API and
  at least one test, and the run needs the remote API password (`MX_UNITTEST_PASSWORD`, or
  `.claude/state/unittest-password` in the workspace). **A project with no unit tests sets
  `"tests": { "unit": false }`**; otherwise every logic change parks.
- **Kickoff now trusts the workspace in Claude Code (SPB-105), reversing 2.25.0's "kickoff never trusts a workspace".**
  It writes the trust into the user's Claude Code config (`~/.claude.json`, or `$CLAUDE_CONFIG_DIR/.claude.json`), so
  interactive sessions in that folder are trusted too, and get the project's own `permissions.allow`. To keep the old
  behaviour, set `"trustWorkspace": false` **before the first 2.27.0 kickoff**: the suite never takes trust away. A
  value other than `true` or `false` counts as `false`.
- **A project whose Jira board Claude must not touch sets `"jira": { "postComments": false }` (SPB-108).** WebCoQuote
  should set it. A value other than `true` counts as `false`.
- **Check `autonomous.app` uses only letters, digits, `-`, `_`, `.` and spaces (no `..`)** (SPB-090). The launch and
  the model-service token now refuse any other name. The default kebab-case name is fine.
- Nothing else.

**Hands-off runs: unit tests before green (SPB-106).**
- `gate-result.mjs 5 green` checks `.claude/state/unit-tests-last.json`, which `run-unit-tests.mjs` now writes after
  every run. Green is blocked by: no Gate 4 result on record; a run from before Gate 4's result, or with
  `--expect-red`; an unreadable record; a run that couldn't start or complete (no password, the remote API refusing,
  the app failing mid-run: exit 2, or a `TIMEOUT`); a failed test (exit 1); or no test shown to have run. Exit 3
  (which tests ran is unproven) passes, noted, when at least one test was counted. `run-unit-tests.mjs` now reports
  "START FAILED" and "STOPPED ANSWERING" (exit 2) where it used to crash.
- A change that is only wording or styling finishes with `gate-result.mjs 5 green --no-logic "<why>"`, refused unless
  the plan and `work/autonomous/<T>-decisions.md` both hold a tier line and every tier is cosmetic. In a hands-off run
  Gate 3 now writes a `**Tier:**` line to the decisions file and Gate 4 copies each reviewer's `TIER` line there. A
  missing decisions file, or any line in it naming a logic or risk tier, refuses it. The result and the report then
  say the unit tests weren't run clean, and why.
- A new rule file, `rules/logic-or-wording.md`, says what counts as logic for Gates 4 and 5.
- Any other words after `green` are refused. A missing `mx` is reported instead of crashing.

**Gates 4 and 5, every session (SPB-109, SPB-110).**
- At Gate 4, a fix that changes logic counts as fixed only after the app is restarted on it and the path is clicked
  through as the role that uses it. Otherwise it is "fixed, not re-run" and goes on Gate 5's new `NOT RE-RUN` line for
  Josh. In a hands-off run, `role-screens.mjs` only reaches a screen, so a fix that needs a submit or save counts as
  re-run only when a `screen-demo` script clicked it through.
- Gate 5's `UNIT TESTS` line can now read "NOT RUN: <why>; <the change has logic | no logic: why>".
- A flow that opens or returns to a page at its end gets a start-screens list on the plan's Demo line, and the demo
  records it once from each. Gate 4's model reviewer reads the Demo line and flags a missing start screen as SHOULD FIX.

**Workspace trust and tools for hands-off runs (SPB-104, SPB-105).**
- Kickoff allows WebSearch.
- The trust step writes only the workspace's entry (nothing when a folder above it is already trusted), under the
  config's lock (waits at most 10 s; a stale lock is cleared after 30 s), keeping the first-ever `.mendix-agentic.bak`
  and the last five timestamped backups. Kickoff stops it after 60 s; a failure is a warning and the run goes on with
  only kickoff's `--allowedTools`. `node lib/workspace-trust.mjs [--check]` trusts a workspace, or checks it, by hand.
- A trusted workspace started from the starter gets WebFetch through the starter's settings.
- Known limits: the rewrite of `.claude.json` isn't byte-for-byte (BOM, line endings); an interactive window under a
  different `CLAUDE_CONFIG_DIR` may not see the trust.

**Jira (SPB-108).**
- With `jira.postComments: false`, Gate 6 makes no Jira write (comment, edit, transition or worklog) and gives the
  approved summary, opening with `AI Generated Summary`, in a fenced block to paste. The `outward-wording` hook refuses
  any Jira write (an MCP tool with "jira" in its server or tool name that isn't a read by its leading verb) whose name
  has "comment" in it or whose input carries a comment anywhere. Worklogs and reads pass.
- The `outward-wording` hook now runs on any Jira MCP tool, not only the listed Atlassian write tools, so
  `outward.forbid`'s wording check covers Jira writes from other Jira servers too. Jira reads skip it.

**A commit over model errors is refused, not stalled (SPB-050).** On 11.12 and 11.15, when Studio Pro asks "The
project contains errors. Do you still want to commit?" (before its Commit window or after the button), `vc.mjs commit`
(including a commit that combines with the server's work), the local commit `vc.mjs pull` makes, and a hands-off
`commit.mjs` with `commitVia: "studio-pro"` answer **No**. Nothing is committed and the step refuses with "ERRORS: the
app has errors": fix them, then commit again. A clean refusal gives Josh's ask back. Before, the step timed out (90 s,
or 3 minutes after the button) and left the question open. If the question couldn't be answered, couldn't be read or
stays open, the refusal says so and the ask stays spent: Josh answers it No in Studio Pro and checks `git log`.
Private constants with no value entered count as errors here, though `mx check` doesn't report them. 11.17's
connection commit hasn't been checked for this. `version-control/SKILL.md` has a new section on it.

**Studio Pro's UI scripts report a Studio Pro that doesn't answer, rather than quietly missing what they look for
(SPB-095).** `run-app.ps1`, `run-app-ui.ps1` and `ui.ps1` make every UI Automation search through one helper (75 s a
try, two tries) and read properties so a timeout is reported, not swallowed. A frozen Studio Pro now costs about 2.5
minutes a query and then fails with a named timeout. Top menus are found from the main window's menus (about 30-85 ms
on 11.17, from about 310-460 ms). `run-app.ps1`'s wait skips a timed-out dialog check, ends within `-TimeoutSec` plus
about 75 s, and says "port closed, but Run > Stop was still enabled" or "Studio Pro never answered UI Automation to
confirm Run > Stop" where it used to say "still running". Proven on 11.17.0.

**Model-service tokens and the pre-write check (SPB-090, SPB-096).**
- The model-service token is read from `%LOCALAPPDATA%\mendix-agentic\` through one reader with one name rule, not
  the old `spb-box` path (`probe-json-structures.mjs` too; its `--app` is the token name). An unsafe token name, a
  missing `LOCALAPPDATA` or a bad port is refused; `model.mjs` says so clearly when there is no `autonomous.app`.
- The pre-write hook's listener-table read now gets up to 60 s (was 8 s), within an 85 s deadline counted from the
  hook's start, under the hook's 90 s limit. The checkout's git calls share that deadline, and one that runs out says
  so rather than reporting the checkout as behind. A listener table it couldn't read says the port "isn't proven".
  `workspace-doctor.mjs` waits up to 60 s for the listener table too.

**restructure.mjs paces module calls and keeps the leftover theme folder (SPB-098, SPB-101).** After a module create
or delete (a failed or timed-out call counts too), the next write waits until 15 s have passed, and `apply` and `undo`
return only once they have, also when they fail; a module delete adds up to 15 s to a run. A module deleted through
the model service leaves `themesource/<module>`: `apply` holds it in `<plan file>.held/` from the command line, or the
system temp folder for a library caller (recorded before anything is removed; a folder that can't all be moved stays
as it was), and `undo` puts it back, setting aside anything new it finds there. SPB-101 couldn't show that Studio Pro's
failing background git fetch causes the module hang (3 stalls in 36 rounds with the fetch failing, 0 in 24 with it succeeding; and not
only two module calls of the same kind), so the gap stays; `scripts.md` has the updated finding.

**Docs.** 11.12.6's refused-create replies are recorded and are now hook test fixtures (SPB-089). Restructure's
self-undo and queue-use on a Call Java Action step are proven on 11.15.0 (SPB-045, SPB-092); 11.15.0 hung once on
back-to-back module creates. SPB-094 and SPB-100 changed only the planning repo's tools.

## 2.26.0 (2026-12-10)

**What a project must do:** nothing. Sessions stop opening Studio Pro the moment they start.

**Studio Pro opens when the work needs it, not at session start (SPB-107).**
- Session start now only checks whether the app is open, on new, resumed, cleared and compacted sessions. When it
  doesn't answer, the session is told so (it may be closed, or open and still loading) and given the launch command,
  and nothing is started. Before, a new session was woken
  to open Studio Pro before Josh had typed anything (the `--wake` hook is gone), and a resumed one never opened it.
- A new core rule: open Studio Pro only when the work needs it (a model read or write, running the app), not for
  planning, docs or git, and start it as soon as that is clear, such as a Gate 1 that has to read the model or an approved plan
  that changes it, so the few-minute launch overlaps other work.
- Safety net: when a session searches for the mendix tools (ToolSearch, a query naming mendix or one of its tools) and
  none come back while the app isn't answering,
  a new PostToolUse hook (`open-on-start.mjs --need`) tells it to open the app if the work needs it, or that a launch
  is already running.
- Session start no longer runs the launcher's dry run; the launch runs the same checks and prints any `REFUSE`
  lines, which the session passes on to Josh. The launch itself is unchanged: same launch lock, same input lock, same log.
- Hands-off runs are unchanged: kickoff opens Studio Pro, and both hooks stay quiet in a run.

## 2.25.0 (2026-12-10)

**What a project must do:**
- **Hands-off runs write their plan with Write/Edit only.** From the start of a run, any shell command that names the
  plans folder and does more than read is refused (Phase A's own `mkdir` of the plans folder and the copy of
  `gate-2-plan/templates/plan.md` to a plan that doesn't exist yet still pass, with plain literal paths). A run session that used the shell for plan files will see
  the refusal and be told to use Write/Edit.
- **An 11.17.0 project no longer needs `commitVia: "studio-pro"`.** A hands-off run on 11.17.0 committed and pushed
  through the default `git` route with no Josh step (SPB-086), so either route works there.
- **To open two 11.17.0 apps side by side, give each workspace its own `mcpPort`** (the dry run warns when two
  known workspaces share one; the launch refuses while the port is already listening).
- Nothing else. `mendix-starter` 2.2.0 needs this version (its check reads `jobs.mjs show`'s new `folder`).

**Two Studio Pro 11.17.0 side by side (SPB-049).** Launching an app on 11.17.0 no longer refuses while another 11.17.0
Studio Pro is open. The same app open twice still refuses. On every other version, another open Studio Pro of it
still refuses.
- **On every version**, launches of one Studio Pro version now take turns through a launch lock
  (`%LOCALAPPDATA%\Mendix\launch-<version>.lock`) and run their checks again inside it; a second one waits and says so. A launch run by the suite (session start, revive, hands-off) waits at most 2 minutes; Josh's
  own launch up to 10.
- On 11.17.0 the launch keeps its MCP port set until Studio Pro reads it (`hold-mcp-port.mjs`, stopped on every exit
  path and when its launcher dies), then proves the port is its own Studio Pro's (reading the listener table up to 3
  times; `UNPROVEN` if it can't) and that the other Studio Pros kept theirs (`MOVED`).
- On 11.17.0 a launch also refuses while another checkout of the same app is open with the model service (they would
  share its token), and warns when two known workspaces on the version share an `mcpPort`. The run configuration is
  set before the port guard starts.
- On 11.17.0 session start's launch lock is per workspace; a second session starting at the same moment is told to
  run `/open-studio-pro` once the first launch is done.
- `which-app.mjs` allows a slow listener table (up to 60 s). On every version the suite's reopen and session-start
  launches now allow up to 30 minutes (were 12 and 15).
- Known limit: a preference changed in one 11.17 Studio Pro can be undone when the other one closes, since each writes
  its whole settings row back. The next launch sets the port again.

**A create Studio Pro refuses no longer traps the session (SPB-058).** On 11.12 a refused create comes back looking
like a success (`Creating documents failed (1 of 1): ERROR: '…' cannot be created.`). Before, the hook recorded it as
unchecked and unsaved and the error gate then blocked on a document that never existed. Now a document named in an
`ERROR` line of a refused or partly successful `ped_create_document` owes no error check and no save, when the call
asked for that name once and no other write touched it. A bare `ERROR` reply (a timeout or a server error), a refused
update, a page patch, a module create, and a reported failure all stay tracked. On 11.15 a refused create may arrive as
a failure, so it stays tracked there.

**On 11.17, `commit.mjs --via studio-pro` parks on any failed push (SPB-085)**, including an outright refusal with no timeout
and no sign-in box ("Never commit again; park"), instead of the old "remote … is X, not Y" refusal.

**The approval hook is tighter, and reads of plans pass (SPB-059, SPB-083).**
- The approval wording can be quoted in a doc or note (an Edit, MultiEdit, Write or NotebookEdit of a file outside
  `work/plans`). It is refused in every shell command and other tool, and an approval line's shape as far as
  "· sha256" (with or without the hash) is refused anywhere.
- Edits to a plan are checked by their result: an Edit or MultiEdit that changes the Approvals section or builds an
  approval line is refused; a Write of a plan is refused if the plan has the section or its new text has any line
  that looks like part of an approval; NotebookEdit of a plan always is.
- Any tool on another MCP server (not the Mendix one) that names `work/plans` or a plan is refused, even a read, in
  every session: the hook can't tell. Path aliases (`::$DATA`, `\\?\`, trailing dots) count as
  the plan.
- Plain reads of a plan pass: `sed -n` ranges and patterns, `head`, `tail`, `cat`, `nl`, `cut`, `sort`, `test`/`[`,
  `grep` (including `"A\|B"` patterns), `ls`/`cat`/`grep` with a glob, `git --no-pager`, `|| true`, and PowerShell
  `gc`/`Select-Object`/`Measure-Object`/`Select-String`.
- A command that names the plans folder counts as a write if it has a `$` expansion, a backtick, a Bash backslash
  outside quotes, a glob (except in a line of only `cat`/`grep`/`ls`/`head`/`tail`/`wc`/`nl`/`cut`), a `#` comment, a
  subshell or block, a redirect to a file, a background `&`, or (PowerShell) a splat or typographic quotes or dashes.
- In a run, `cd` into the plans folder is refused. A shell already inside it counts as naming it, in any session.
- Known limits, in the hook's header: the suite's own `approvals.mjs` or review server driven by hand, git or tar
  restoring a plan, swapping `current-ticket`, running `gate.mjs` without the run marker, PATH shadowing, and an
  approval line pieced together across edits of a file outside `work/plans`.

**`jobs.mjs queue-use` refuses a call that returns a value (SPB-053).** Studio Pro only runs something that returns
Nothing on a task queue (`mx check` CE7033 / CE7038); before, the write went through and `mx check` failed. A Call Java
Action on a queue is now proven on 11.12.6 (fixed and exponential retry, `queue-off`, `delete queue`).

**`jobs.mjs show event|queue` prints the unit's `folder`** (read from the `.mpr`; `null` if it can't be read) (SPB-054).

**Module creates and deletes (SPB-042).** Two back to back hung Studio Pro 11.12.6 in 2 of 8 rounds; the cause isn't
known. `studio-pro-authoring` *scripts* now advises about 15 s between module creates and deletes (an unproven
precaution) and treats a module call with no answer in 2 minutes as this hang.

**The planning repo's opener (`planning/tools/open-app.ps1`, not part of the plugin) writes the model-service token
where `model.mjs` reads it (SPB-044).** `model.mjs` exports `tokenFileFor(app)`. Nothing changes for projects.

**Untrusted workspaces (SPB-084).** A workspace Josh never trusted in Claude Code loses only its `permissions.allow`
(and `additionalDirectories`); kickoff's `--allowedTools` stays a run's only grant, and kickoff never trusts a
workspace. `run.md` tells a run session that a tool outside its list (WebFetch, WebSearch) may be refused and to do
without it or park. A test pins kickoff's list.

**Docs say commits go through version-control (SPB-078).** Commits and pushes of the app go through the
`version-control` skill (`vc.mjs`) or a hands-off run's `commit.mjs`, not "Josh commits from Studio Pro". The
`studio-pro-commit` floor rule's wording says Claude never calls `vc_commit`/`vc_push` on the connection directly; its
id, hook and `autonomous.commitVia` exception are unchanged.

**Shipped in 2.23.0 without a note:** the Studio Pro trap list's row that a popup's × rolls back the form behind it
(SPB-062).

## 2.24.0 (2026-12-09)

**What a project must do:** a project on Studio Pro **11.17.0** (that exact version; other 11.17 patches are still
unproven) can drop `--unproven` / `-Unproven` from hands-off runs. The proof committed through Studio Pro's connection
(`autonomous.commitVia: "studio-pro"`); the default `git` route wasn't exercised on 11.17, so an 11.17 project should
set `commitVia: "studio-pro"` for hands-off runs. Nothing else is required. If Studio Pro ever shows its version-control Sign In box, Josh answers it once ("Keep me signed in").

**Hands-off runs are proven on Studio Pro 11.17.0 (SPB-076).** A run on an 11.17 proof copy of Ameristar Orion X went from
plan to a pushed ticket branch with no Josh step, committing and pushing through Studio Pro's connection. 11.17.0 is now
in `PROVEN_VERSIONS`; 11.15 stays unproven. Fixes the run needed:
- A run's unattended sessions may run the suite's model-review workflow (`Workflow(mendix-agentic:model-review)` only),
  so Gate 4's review is no longer refused.
- `run-app.ps1` records where the app answered (`.claude/state/app-url`) and clears it before a start and on a confirmed stop; role
  screens and demos use it before `localAppUrl`.
- The plan, summary and parked pages tolerate a manifest with a BOM, and read a relative path (summary file, recording)
  from the workspace when it isn't beside the manifest.

**Studio Pro's sign-in box is checked before a connection commit or push (SPB-074).** On 11.17, `vc.mjs` and `commit.mjs --via
studio-pro` first look, read-only, for Studio Pro's version-control Sign In box before every commit and push. If it is showing they send nothing and
refuse with "answer Studio Pro's sign-in box first" (a hands-off run parks). A box raised by the commit itself (the first
one for a Windows user) can't be seen beforehand: that step times out, the refusal names the box, and the commit may still
land, so it is never run again. A look that fails prints "couldn't look for Studio Pro's sign-in box" and the step goes ahead.
- **`commit.mjs --via studio-pro` now parks when its push times out or waits on the box** ("Studio Pro committed
  <sha>, but its push didn't finish… Never commit again"), where 2.23.1 logged it and carried on. A push that fails
  outright, with no timeout and no box, still doesn't park.

**Shipped in 2.23.0 without a note:**
- **version-control (SPB-064):** after a commit, merge or pull made outside Studio Pro, Josh closes it without
  saving and the session reopens it (`open-studio-pro`) before the next model write. Studio Pro's in-memory model otherwise saves the old side back over the merge.
- **XPath chapter (SPB-065):** `=` on a string is case-sensitive on PostgreSQL, so a case-insensitive duplicate check
  can't move into the query as `[Name = $Typed]`; narrow with `contains()` and finish with a lower-case list Find.

## 2.23.1 (2026-12-09)

**Saving presses File › Save All instead of Ctrl+S (SPB-063).** `save-app.ps1` now opens File › Save All through UI
Automation, with no key and no mouse. Ctrl+S saved only the document in front; Save All saves every open document.
- If the menu route fails (menu or item not found, or Save All greyed out), it closes the File menu and falls back to
  the old route (Studio Pro to the front, Ctrl+S), and says so. Its output names the route that saved. Exit codes are
  unchanged: 0 saved, 2 not confirmed.
- Studio Pro may still come to the front for a moment: opening a menu through UI Automation activates it (seen on 11.17).
- **`private-value.ps1`** presses the app node's expand button through UI Automation where the row has no expand
  pattern (11.17), only on a node 11.17 names as closed, and clicks it with the real mouse only if the press fails.
- **`probe-background.ps1`** (shipped in 2.23.0 without a note; for testing a Studio Pro version, not used by any skill): reports which Studio Pro
  steps work with Studio Pro behind other windows. On 11.17, only reading and scrolling did; every action brought
  Studio Pro forward, and the App Explorer's context menu didn't open without the real right-click.
- **What a project gets:** only 11.12.2 projects and projects without `studioProVersion` run `save-app.ps1`
  (11.12.6, 11.15 and 11.17 save every write themselves). Nothing to do.

## 2.23.0 (2026-12-09)

**Studio Pro 11.17 support (SPB-066).** 11.17's connection drops the `ped_*` document tools for one script tool,
`lisp_run_script`. The suite now speaks it, and uses it for jobs that used to need Josh, the model service or a
Studio Pro window. Detail: `studio-pro-authoring/reference/studio-pro-11.17.md`; results: `tested-limits.md`.
- **Reads, writes and error checks as scripts (SPB-067).** The connection layer, `check-all.mjs` and the read-only
  helpers find, read, describe and check through scripts on 11.17.
- **The safety hooks know 11.17's writes (SPB-068).** A script with any write command takes a restore point, needs
  the open Gate 3, owes an error check before the turn ends, and gets no save note (11.17 saves every write itself).
  A clean `check-errors` clears only what it covered. It clears nothing when it ran:
  - before a write in the same script;
  - after a method call or delete in the same script, where Studio Pro can answer for the old model;
  - narrowed with `:severities`.
  A write the hooks can't name owes a whole-app check. A mapping's automatic mapping also owes its domain model's
  check. Review agents may only read; builders may only write their brief's documents.
- **Commit and push without a window (SPB-069).** `vc.mjs` (and `commit.mjs --via studio-pro`) use Studio Pro's own
  commit and push handlers on 11.17. 11.12 and 11.15 keep the Commit window: on 11.15 the handler waited behind a
  sign-in box (SPB-074).
- **Authoring and the microflow builder (SPB-070).** `mf-build.mjs` writes a new flow as up to three scripts (create,
  update, finish). Its spec is the same as on 11.15. The chapters say what changes on 11.17.
- **Now Claude's on 11.17 (SPB-071):**
  - layouts and snippets: `mendix-layouts`' scaffold route is for 11.12/11.15;
  - Java action definitions, with `compile_java`. A failed compile still answers `isError: false`; read the text;
  - JSON structures and import/export mappings;
  - new module roles, and granting them to a user role;
  - every access-rule change except taking a role off a rule. `access-rules.mjs plan` prints one script on 11.17.

  Taking a module role off a user role or a rule stays a Studio Pro step for Josh: the connection has no way to remove
  one.
- **Not yet on 11.17:** hands-off runs (`run.mjs` still refuses 11.17 without `--unproven`; SPB-076), nanoflows and
  scheduled events (as on 11.15).
- **The version-control guard reads a request the way it is said (every version).** A sentence that asks for a step
  and then mentions errors ("make a branch X and fix the 14 errors, then commit and push") was taken as a report
  and refused. Now the errors an ask is about fixing ("fix the 14 Order errors", "resolve those errors", "fix what
  failed": the fix verb opens its clause and the errors are its object, at most three words on) and the branch name,
  as a whole word, are set aside. Any other report word (failed, errors, why…) anywhere in the sentence still makes
  it a report: "The switch to main failed", "it failed, make a branch X", "the last step, switch to main, failed" and
  "fix the errors so switch to main stops failing" are still refused.
- **Asking for the branch you're already on is done, not refused (every version).** `vc.mjs branch X` (or `switch X`)
  when the checkout is already on X, and for a new branch X is already on the server, says so and stops. Before, it
  refused because Studio Pro was open, so a rerun of a request whose branch step had already run stopped there.
- **`private-value.ps1` works on 11.17.** 11.17's App Explorer names a row "Expand App 'X' App 'X'" and only shows
  the rows on screen, and its App Settings grids and boxes have no ids. The script now reads both namings, scrolls the
  explorer to the top first, and finds the grids and boxes by place when the ids are missing.
- **What a project gets on 11.12 / 11.15:** the guard and branch changes above; nothing else changes.
- **What an 11.17 project must do:**
  - set `studioProVersion` to `11.17.0` and `mcpPort` to its 11.17 port in `.claude/mendix-project.json`;
  - after `mx convert` from 11.15, fix what the converter's error check reports. On Ameristar Orion X: 14 CE1571 on
    action buttons whose page parameter had no explicit argument; 11.15 had none.
  - answer Studio Pro's version-control sign-in box once per Windows user (Keep me signed in: Yes). Until then a
    commit waits behind it: `vc.mjs commit` times out and says to look for an open box, and the commit lands once
    the box is answered (the SPB-072 proof hit it on a local `file://` remote too).

## 2.22.0 (2026-12-09)

**Gate 5's whole-app error check is the local build, not a sweep of every document (SPB-073).** Gate 5 asked for
`ped_check_errors` over the whole app. On 11.12.x there is no whole-app form, so every document of every module was
named; in a Titan Time Gate 5 run on 11.12.6, 7 batches of 20 documents timed out at the connection's 30-second limit
and had to be re-checked one at a time. Every document written is already checked right after its write (Gate 3),
and a local build refuses to finish while any document in the app has an error, so a clean build and start shows
the whole app is clean.
- **`gate-5-prove` step 1** now builds and starts (or restarts) the app after the last fix, whether or not the project
  has unit tests, wherever Claude may run it, and reports `ERROR CHECK` as that build's result. A hands-off run starts
  it once with `run-app.ps1`, as before (`autonomous/reference/run.md` now says that start is the check); a session
  Josh drives with `allowRunApp: true` uses `app-run.mjs --restart`, or `run-app.ps1` where the connection has no
  handler to run the app (11.12.x; needs the workspace's `autonomous` block). A start that fails is looked at for errors first (on 11.15.x one
  `{}` call lists them; on 11.12.x the plan's documents, then the Errors pane or, in a hands-off run, `mx check`), and
  the ones this change caused are fixed; a "contains errors" refusal is never clean. Step 2's unit tests use that
  build.
- **Where Claude can't run the app** (`allowRunApp` off, no local run to drive, or it won't start for a reason that
  isn't an error), it falls back to `ped_check_errors`: on 11.15.x the one call with no filter (`{}`), which is cheap
  and still checks the whole app; on 11.12.x every document in the plan's documents list, reported with "the whole
  app was not checked". The unit tests there still need Josh to run the app, as before (he is asked).
- **Unchanged:** the error check after each write at Gate 3, the error gate that holds a turn while a written document
  is unchecked, the stale-checker (`Check ID`) handling, and a hands-off run's `mx check` at Gate 5. The 11.12.x
  whole-app sweep in `expressions-and-errors.md` stays for the steps that still ask for it (the starter's setup,
  turning on OQL v2, a release runbook), now with the timeout seen on Titan Time.
- **What a project must do:** nothing. A project with `allowRunApp: false` on 11.12.x gets a Gate 5 report saying the
  whole app was not checked; turning `allowRunApp` on (with the `autonomous` block on 11.12.x) gets the build check.

## 2.21.0 (2026-11-19)

**A session Josh drives can make the model-service writes once he has approved Gate 1 (SPB-057).** Until now the
scripts that write through Studio Pro's model service (task queues and scheduled events in `jobs.mjs`, layouts,
security, settings, JSON structures, nanoflows, conversions) asked for a hands-off run's approval: a current ticket
and a plan approved on the review page. A hand session can give neither, so those steps fell back to Josh by hand,
even after he had approved the work (WebCoQuote, 2026-11-19). Josh's own launch didn't start the model service either.
- **The write gate in a hand session** (no `MENDIX_AUTONOMOUS_RUN`) passes on Josh's Gate 1 approval:
  `work/gate-1/<ticket>.json` approved for its latest round, with the plan written (`work/plans/<ticket>.md`, or
  `<ticket>-<date>.md` for work with no ticket). The ticket is `MENDIX_TICKET` when set, else the work in progress:
  the ticket whose Gate 1 record or plan changed last, approved or not, so an older ticket's approval left behind
  never opens the gate for newer work. A run's review-page approval also passes, but only when its ticket is that
  work in progress, never a run's ticket left behind. Without an approval the write is refused with a message that
  says so. No separate plan approval is read in a hand session (Josh, Gate 1 SPB-057). A hands-off run's gate is
  unchanged: the review page only.
  `node <scripts>/gate.mjs 3` (no ticket) checks the same gate and names the ticket.
- **`open-studio-pro.ps1` starts the model service** for a project with `autonomous.app` and `autonomous.modelPort`
  (a fresh token in `%LOCALAPPDATA%\mendix-agentic\<app>.model-token` and Studio Pro's `--web-server-*` switches),
  and nothing else: no automation mode, so Studio Pro behaves as before. The session-start opener and `revive.mjs`
  launch through it, so they get the service too. A model port that is already listening only warns; one equal to
  `mcpPort`, or that isn't a port number, isn't used, with a warning. The token step is shared with `open-app.ps1` (`launch-core.ps1`
  `Get-ModelServiceArgs`).
- **Proven on the throwaway (11.12.6):** opened through `open-studio-pro.ps1`, a hand session was refused before
  Gate 1's approval, then made a task queue, a per-minute scheduled event and `queue-use`, with `mx check` 0 errors.
- **What each project gets:** Titan Time, Brookfield, WebCoQuote, Ameristar Orion X, DataConnect and Purchasing all
  have `autonomous.app` and `autonomous.modelPort`, so each gets the model service on its next launch through the
  suite, and its hand sessions can run `jobs.mjs`, `layout.mjs`, `security.mjs` and the rest after Gate 1.
- **What a project must do:** reopen Studio Pro through the suite (`/open-studio-pro`) once, when it has no unsaved
  work: a Studio Pro opened before this release has no model service. On 11.12.6 a launch without automation mode
  stops at Studio Pro's Sign In window if that version isn't signed in; sign in once.

## 2.20.0 (2026-11-19)

**Task queues and scheduled events are proven on Studio Pro 11.12.2, and new flows built from a spec work on 11.12.x
(SPB-055).** 2.18.0 and 2.19.0 were proven on 11.12.6 and 11.15.0 only. On a Titan Time copy (11.12.2), every queue and
scheduled-event command (and restructure's handling of both) passed with `mx check` 0 errors after every step; the
schemas match 11.12.6. One thing failed, and it is fixed:
- **`mf-build.mjs` sends the return type in the shape the version takes.** Studio Pro 11.12.2 and 11.12.6 refuse a new
  microflow whose `returnType` is the string `"Void"` (`Expected an object, got string`), and 11.12.2 answers that
  refusal without flagging it an error. `mf-build.mjs` sent the string (11.15's shape), so a flow built from a spec
  never got created on 11.12.x. It now sends `{type: "Void"}` (or `{type: "Object", entity}`) on 11.12.x, from
  `--version` or the workspace's `studioProVersion`; 11.15, and no version, keep the string. A queued call built this
  way passes `mx check` on 11.12.2, 11.12.6 and 11.15.0.
- **Found on the way:** on 11.12.2 a create over the connection reaches disk, but the updates after it wait for a save.
  The after-write note's `save-app.ps1` saves them (first proof of that save on a really unsaved change), so nothing
  changes there; `tested-limits.md` and `scripts.md` now say so.
- **What each project gets:** Titan Time, WebCoQuote, DataConnect and Purchasing (11.12.2) can rely on queue and event
  work, and Brookfield (11.12.6) and those four can build new flows from a spec.
- **What a project must do:** nothing. Keep `studioProVersion` set in `.claude/mendix-project.json` (every current
  project has it); without it `mf-build.mjs` builds 11.15's shape and says so on stderr (with the
  settings file's problem, if it has one). A bare `--version` is refused.

## 2.19.0 (2026-11-19)

**Scheduled events: create, change, rename, delete and move, with no person (SPB-052).** Until now a session could
make an event only daily or every few hours, always on UTC, with nothing proving it passed `mx check`, and deleting
a microflow an event ran stopped for Josh. Now, all proven with `mx check` on 11.12.6 and 11.15.0:
- **`jobs.mjs event-new <Module.Event> <Module.Microflow> <schedule>`** takes every schedule kind Studio Pro offers:
  `--every-minutes N`, `--hourly N [--at-minute M]`, `--daily HH:MM`, `--weekly mon,wed --at HH:MM`,
  `--monthly 1|last-friday --at HH:MM [--every-months N] [--month-offset K]`, `--yearly 12/31|9/first-monday --at HH:MM`.
  Also `--time-zone server|utc`, `--overlap skip|delay`, `--start`, `--doc`.
- **New events use the app's scheduled-event time zone** (`Server`), not UTC (Josh's choice), and start disabled.
- **Checked before writing:** the microflow exists and takes no parameters; every number is in range (`mx check`
  lets a 25:00 event through).
- **`jobs.mjs event-set`** changes the schedule, microflow, time zone, overlap, start, documentation, enabled and excluded.
- **`jobs.mjs rename event` / `delete event`** go through `restructure.mjs` (plan, apply, checks, undo). Deleting an
  event also deletes its microflow when nothing else uses it, as for any document, and lists it.
- **`restructure.mjs`:** deleting a microflow a scheduled event runs deletes the event too and lists it (Josh's
  choice), instead of stopping; `--replace-with` points the event at the replacement. A move puts an event in a folder.
- **What each project gets:** scheduled event work no longer stops for Josh in Studio Pro.
- **What a project must do:** nothing. Check the app's scheduled-event time zone is set to the business zone
  (App Settings, `app-settings.md`) before relying on "Server" times.

## 2.18.0 (2026-11-19)

**Task queues: create, change, rename, delete, and put calls on them, with no person (SPB-051).** Until now a
session could make a queue and change its parallelism, but nothing had run it through `mx check`, nothing else
about a queue could be changed, and deleting one left any call on it broken. Now, all proven with `mx check` on
11.12.6 and 11.15.0:
- **`jobs.mjs queue-new` / `queue-set`** set every queue setting: `--parallel N` (or an Integer or Long constant, `@Module.Const`),
  `--cluster-wide true|false`, `--doc`, and on `queue-set`, `--excluded true|false`.
- **`jobs.mjs queue-use <Module.Flow> --call <Module.Called> --queue <Module.Q>`** puts a Call Microflow or Call Java
  Action on a queue, with `--retry fixed|exponential` and its timings (`--retries`, `--interval` or `--initial`/`--max`,
  `--unit`). **`queue-off`** takes it off. A flow that calls the same thing twice lists the activity ids; `--activity`
  picks one.
- **`jobs.mjs rename queue … --to <NewName>`** repoints every call on the queue. **`jobs.mjs delete queue …`** takes
  every call off it, so those calls run the work right away (Josh's choice), or moves them with `--replace-with`.
  Both go through `restructure.mjs` (plan, apply and its checks), which now handles a queue reference this way
  instead of stopping.
- **`mf-build.mjs`**: a call step takes `retry` next to `queue`; a queued call with a retry is proven on 11.15.0.
- **What each project gets:** queue work no longer stops for Josh in Studio Pro.
- **What a project must do:** nothing.

## 2.17.0 (2026-11-18)

**A pull commits local changes locally first, and never pushes (SPB-047).** Until now a pull stopped when the
checkout had uncommitted changes and the server had new work, and a pull with commits on both sides combined them
and pushed the result. Now:
- **Uncommitted changes are committed locally first.** When the server has new work and tracked files have
  changed, `vc.mjs pull` presses Studio Pro's own **Commit locally** (the arrow beside Commit and Push), with the
  message "<ticket key from the branch> local changes saved before pull", then pulls. The commit carries Studio
  Pro's note and nothing goes to the server. The same checks as a commit run first: no agent files among the
  changes, and the message held to `outward.forbid`. Untracked files alone don't start it (as before), but once it
  starts, Studio Pro's commit takes them too.
- **A pull never pushes.** Combining with the server's work (rebase, or merge when Josh's message says so) ends
  locally: Rebase complete's Finish, or the merge bar's Commit then Commit locally. `vc.mjs` says how many commits
  wait for a push; pushing is its own step (`vc.mjs push`). This reverses 2.16.0's push after a pull's combine.
  A commit still pushes.
- **Nothing new on the server: nothing happens.** No commit, no pull; `vc.mjs` says so.
- **A clash** is backed out as before; the local commit stays and is named, with "never commit them again".
- **No Commit locally on a Studio Pro version** (or it can't be pressed): nothing is committed, the pull doesn't
  run, and Claude tells Josh. Proven present on 11.12.6 and 11.15.
- **A branch with no server branch** is refused by a pull, as by a commit or push.
- **What each project gets:** a pull no longer stops on local changes, and no longer pushes.
- **What a project must do:** nothing.

## 2.16.0 (2026-11-18)

**Push and pull need no ask, the same as commit (SPB-046).** Until now `guard-vc` let a commit through whatever
Josh's latest message said, but refused a push or pull his message didn't ask for, once per message. Now push and
pull get the pass the same way a commit does: Claude pushes or pulls when the work calls for it, says what it did
and how it ended, and Josh undoes one he didn't want. Neither spends his asks, so there is no once-per-message
limit on them.
- **Combining needs no ask either.** When the server and the branch both have new work (a commit while the server
  is ahead, a pull with commits on both sides), Studio Pro combines them and pushes the result without Josh having
  said "commit, pull and push". It's a rebase unless his latest message is about version control and says "merge"
  and not "rebase" ("merge the two pages" doesn't count). A clash is still backed out, nothing is pushed, and the
  files are named.
- **A pull with uncommitted changes refuses whenever the server has new work**, not only when both sides do
  (Studio Pro won't pull over them, and its warning left open greys Pull out). It says to commit instead: a commit
  pulls, combines and pushes in one round.
- **A branch his message names counts only when the message asks for that step.** "The push to main failed" no
  longer makes a push refuse for not being on main.
- **His "don't push" is up to Claude now.** The guard doesn't stop a push or pull after "don't push yet" or a
  declined prompt; the skill tells Claude to hold off until he says otherwise.
- **Unchanged:** switch and new branch still need his latest message to ask, with the branch named, once per
  message. Every step still runs only through `vc.mjs`, in the main session, in the session's own workspace, and
  not in a hands-off run. A branch his message names ("push to develop") must still be the one checked out.
- **What each project gets:** no more stopping to wait for "push" or "pull". A pull can now change the model
  Studio Pro has open without Josh asking; the skill tells Claude to say when it pulls.
- **What a project must do:** nothing. A project whose own `CLAUDE.md` says Claude pushes or pulls only when Josh
  asks keeps that rule (project rules win); drop it to take this one. None of the current projects has one.

## 2.15.0 (2026-11-18)

**A delete, rename or move that leaves something broken now undoes itself (SPB-041).** `restructure.mjs apply`
used to stop at exit 1 and leave the undo to the session. Now it proves its own change. It reads the model back for
anything still pointing at a gone name, and runs `check-all.mjs` on every document it changed. When a snippet or
the app settings are involved, it also compares `mx check` with a run taken before the change. If apply fails
partway, a reference is left, a document has errors or `mx check` has a new error, it runs `undo` itself and
prints what it found. Before changing anything, it error-checks the documents it will edit and refuses if one
already has errors, because it couldn't tell those from its own. Exit codes:
- 0: clean.
- 1: rolled back; the app is as it was.
- 2: refused; nothing changed. This covers a document already broken, a plan with STOP lines, a plan file applied
  before (make a fresh plan), and a first write that is refused.
- 3: kept, but a check couldn't answer (stale, unknown, no connection, `mx` didn't run). Tell Josh which to check.
- 4: the undo failed too; recover from the restore point.

The plan file records `outcome` and `why`. The library gains `applyChecked`, `cliChecks`, `readCheckAll` and
`newMxErrors`.
- The `mx check` comparison follows renamed and moved names, so a document's existing error isn't counted as new.
- A removed menu item is checked by the read-back only, and the result says so.
- A check-all that times out still counts the errors it printed.

Also fixed: on 11.12.6, `check-all.mjs` reported a document with errors as UNKNOWN. That Studio Pro lists errors
as `'Mod.Doc': - The selected microflow ... no longer exists.` with no Check ID; those are now ERRORS. Proven on
11.12.6: a delete whose `--replace-with` isn't a microflow undid itself (exit 1, every touched unit back), a
caller already broken was refused, and a clean delete ended at 0.

- **What each project gets:** restructures that never end halfway. On 11.12 projects (Brookfield), `check-all.mjs`
  now reports real errors as errors.
- **What a project must do:** take this release. A run that relied on `apply` exiting 0 before a manual
  error-check should read the new exit codes instead.

## 2.14.0 (2026-11-17)

**Delete, rename and move now cover nanoflows, snippets, enumerations and constants (SPB-040).**
`restructure.mjs` finds a name used inside an expression: an enumeration value (`getKey(Mod.Enum.Value)`) or a
constant (`@Mod.Const`) in an argument, log node, header, condition or XPath. Names are matched as whole tokens
and never inside `'...'` string literals. A rename, a move or `--replace-with` rewrites them there. Before, they
were missed, so a rename left them broken and the read-back didn't notice.

On a delete:
- a use inside an expression stops the plan, and so does an enumeration that is an attribute's or parameter's type;
- a deleted constant's run-configuration values are removed along with it;
- a deleted snippet is taken off the pages and snippets that show it (one shown by a layout stops the plan).

Also fixed: a delete took out the whole call activity or button around *any* reference inside it. A deleted
enumeration used as a call's argument would have had the call spliced out. Now only a reference that just points
at a document is taken out; anything else stops the plan. Two calls to what is deleted that sit next to each
other in one flow now stop the plan; before, the second splice aimed at a flow the first had removed. A
`--replace-with` on a constant no longer leaves a run configuration with two values for the replacement. When a snippet or the app settings change, `apply`
prints an `mx check` line, because the connection can't check those. Proven on 11.12.6 and 11.15.0: delete,
rename and move for each of the four types, each undone exactly.

- **What each project gets:** delete, rename and move for these four types; plans that stop instead of
  guessing on expression uses.
- **What a project must do:** take this release. On 11.15, Studio Pro may stall on a model save after a
  restructure (SPB-042): close it, discard and reopen, as for 2.13.0.

## 2.13.0 (2026-11-17)

**Sessions can delete, rename and move documents, folders and whole modules, and fix what used them (SPB-037).**
New `autonomous/scripts/restructure.mjs plan|apply|undo` works through Studio Pro's model service. A delete goes
ahead with dependents: a flow, page or snippet nothing else needs any more is deleted along (never one marked as
used), and anything still used keeps working with the broken link taken out (a call spliced out of its flow, a menu
item or button removed) or pointed at `--replace-with`. What it can't take out safely (a home page, a menu item with
sub-items) stops the plan. A rename updates every reference. A move copies to the new module or folder, repoints
callers, maps module roles by name, and deletes the old one. `undo` puts every touched unit back from the plan's
snapshots (a module brought back sits at the end of the App Explorer: saving its place hangs Studio Pro).
Marketplace modules and `System` are refused unless named with `--allow-module`; renaming a module stays
Josh's Studio Pro step (the service refuses it). Gate 1 now says plainly what goes away, Gate 2 lists every
deletion, and "auto-approve" stops on any delete or move to another module. `model.mjs` gained `all()` and
`createAs()`; its `delete` is no longer the documented route.

- **What each project gets:** delete, rename and move as Claude steps wherever `autonomous` settings carry a
  `modelPort`; Josh's Studio Pro step otherwise.
- **What a project must do:** take this release. If Studio Pro stops answering mid-restructure, close it, discard
  the checkout's changes and reopen (`studio-pro-authoring/reference/scripts.md`).

## 2.12.0 (2026-11-17)

**The shell may write into a Mendix checkout again; the guard only stops mxcli and mx model writes (SPB-038).**
`hooks/guard-exec.mjs` no longer refuses Bash or PowerShell writes (redirections, `cp`/`mv`/`rm`, `sed -i`,
`Set-Content`, `Copy-Item`, `Remove-Item` and the rest) into the project's checkout or any other app folder, nor
removes of a folder that holds one. The `checkoutWrites.allowedPaths` setting is gone with it. mxcli and mx stay
read-only, still read inside `bash -c`, `powershell -Command`, `cmd /c`, `eval` and literal scripts on stdin. The
safety-floor rule `command-writes` now reads "The command line never writes the model (mxcli, mx)." The lint toolkit
says the session copies rules beside the app itself.

- **What each project gets:** no more "this writes into the Mendix checkout from the shell" refusals.
- **What a project must do:** take this release. A leftover `checkoutWrites` block in `.claude/mendix-project.json`
  is ignored; delete it when convenient (Titan Time, WebCoQuote, Ameristar Orion X, DataConnect and Purchasing
  have one).

## 2.11.0 (2026-11-17)

**After the suite opens Studio Pro, the session connects to it by itself; Josh no longer types `/mcp` (SPB-036).**
Claude Code 2.1.326 reconnects a failed HTTP MCP server when the session searches for its tools (SPB-035, proven
on the throwaway in an interactive session). The session-start messages (`hooks/open-on-start.mjs`: launch,
already-opening, refused) and `open-studio-pro` (its `Open.` line, dry run and skill) now tell the session to load
the mendix tools with ToolSearch once Studio Pro answers and carry on. The session-start messages wait for the app with
`mcp-ping.mjs <port>` first; every path searches a second time 30 s later if the first finds nothing; `/mcp` is only the
fallback when the tools still don't come back. The launch message lists each launcher outcome on its own line.

- **What each project gets:** no `/mcp` step after Studio Pro opens at session start or through `/open-studio-pro`.
- **What a project must do:** take this release. No `.mcp.json` change.

## 2.10.0 (2026-11-17)

**The agent converts microflows to nanoflows (and back) itself in normal sessions; Josh is no longer asked to
right-click (SPB-021).** New `skills/mendix-nanoflows/convert-flow.mjs --app-dir <app> <Module.Flow> microflow|nanoflow`
saves Studio Pro, checks the saved model (the flow is the other kind, the new name is free), runs `scan-nanoflows.py`
before any convert to a microflow, presses Studio Pro's own Convert, then saves and reads the result back. When
Studio Pro warns that some usages can't be re-pointed, it presses **Show usages** (never Convert), prints the usages
and exits 3 with nothing converted. `autonomous/scripts/convert-ui.ps1` gains `-Mpr` (find Studio Pro by the `.mpr`;
no Gate 3 check, which only hands-off runs have) and the same usages handling, so hands-off runs now report the
usage list too instead of a bare "not answered". The `mendix-nanoflows` skill uses the command in Paths A and B.

- **What each project gets:** no more "right-click → Convert" requests during nanoflow work. Flows in Marketplace
  modules (a collapsed group in the App Explorer) still fall back to asking Josh.
- **What a project must do:** take this release.

## 2.9.0 (2026-11-16)

**The suite saves Studio Pro itself; Josh is never asked to press Ctrl+S (SPB-020).** On a Studio Pro version whose
connection writes don't save themselves (anything but 11.12.6 and 11.15.x, or when `studioProVersion` isn't set),
the after-write and session-start notes now hand the agent a save command instead of saying the work is waiting on
Josh's save. The new `skills/autonomous/scripts/save-app.ps1 -Mpr <path>` finds the Studio Pro holding that `.mpr`,
takes the input lock, brings it to the front for a moment, presses Ctrl+S and confirms the `.mpr` changed (twice,
then reports; each attempt is recorded so the note does not repeat for the same writes). It refuses while a dialog
is open, and an unconfirmed save is reported, never handed to Josh. It saves Josh's own unsaved edits too. Every "ask Josh to save"
in the docs (pre-commit, lint, diff, snippet, validate, nanoflows, role-visibility, model-builder) now says to run it.

- **What each project gets:** no more save requests. On 11.12.6 and 11.15 nothing changes (writes already save).
- **What a project must do:** take this release.

## 2.8.1 (2026-11-16)

Docs only: `tested-limits.md` no longer says user roles and module roles are always Josh's Studio Pro steps;
it points to the model-service routes (2.8.0). Nothing for a project to do.

## 2.8.0 (2026-11-16)

**Sessions add and remove module roles on a user role themselves.** Until now, giving a user role a module
role (or taking one away) was always Josh's Studio Pro step. `security.mjs user-role-modules <UserRole>
--add Mod.Role,... --remove Mod.Role,...` makes the change through Studio Pro's model service, reads every user
role back and refuses anything ambiguous: an unknown user role or module role, an add already there, a remove
not there, or a change that leaves the role with no System role (SPB-019). Proven on 11.12.2, 11.12.6 and 11.15.0.

- **What each project gets:** all six projects (11.12.2, 11.12.6, 11.15.0) lose that Studio Pro step. Plans list
  an added module role as a security change Josh approves; a removed one is listed plainly.
- **What a project must do:** take this release. Like every model-service command, it needs the `autonomous`
  section with a `modelPort` in `.claude/mendix-project.json` and Studio Pro opened by the suite.

## 2.7.0 (2026-11-16)

**On Studio Pro 11.12.2, sessions now make every access rule change themselves.** Until now, removing a
rule, changing a rule's default rights or changing one field's rights were Josh's Studio Pro steps on 11.12.2,
because that version refuses those changes in place (SPB-015). Sessions now retire the old rule (its XPath is set
to `[false()]` and create/delete are switched off, so it grants nothing) and add a corrected copy at the end of the
rule list, in calls the helper prints; `check` confirms the result and a clean error check (SPB-032). Retiring is
used only on an entity known to be persistent and when no retired rule with the same roles exists; otherwise the
helper still prints Studio Pro steps for Josh.

- **What each project gets:** Titan Time, WebCoQuote, DataConnect and Purchasing (11.12.2) lose those three
  Studio Pro steps. Brookfield (11.12.6) and Ameristar Orion X (11.15.0) are unchanged: they already changed rules
  in place. Untested versions still get Studio Pro steps for every change.
- **What a project must do:** nothing. A retired rule stays in the model with XPath `[false()]` and its roles; the
  plan lists deleting it in Studio Pro as an optional tidy-up for Josh. Nothing depends on it.
- `access-rules.mjs` passes over a retired rule when another rule also matches (name it with `--xpath-is "[false()]"`).
- `security.md`, `tested-limits.md`, `scripts.md` and `gate-2-plan` say so; the version table now reads Claude for
  every change on 11.12.2.

## 2.6.0 (2026-11-16)

**Sessions create JSON structures, and the import and export mappings on them, on every Studio Pro version.**
What a project must do:
1. Take this release (2.6.0).
2. Have the `autonomous` section in `.claude/mendix-project.json`, which `setup.mjs` adds. It carries
   `modelPort`, and it also switches on the suite's approval gate for model writes in that workspace.
3. Let the suite open Studio Pro (`open-app.ps1`), so the model service runs. These commands never use MCP.
4. Have a current ticket whose plan Josh approved on the review page. Every `json.mjs` write checks Gate 3 like
   every other model write, in hand-run sessions too.

- **What each project gets:**
  - **Titan Time, WebCoQuote, DataConnect, Purchasing (11.12.2) and Brookfield (11.12.6):** JSON structures and
    mappings for the first time. On 11.12.x MCP refuses to create, read or change them, and its error check doesn't
    know them.
  - **Ameristar Orion X (11.15.0):** the same route as everyone else. MCP could create a structure on 11.15 but never
    showed its fields, and refuses mappings there too.
  - **Turned on with this release:** DataConnect and Purchasing (locally; neither is a git repo). Both already had
    the `mendix` MCP server pre-approved.
  - **Brookfield:** on branch `chore/suite-autonomous-model-service`, waiting for Josh to merge. Its `main` has an
    uncommitted `suite` version edit in the same file; commit or drop it first. The branch also pre-approves the
    `mendix` MCP server in `.claude/settings.json` (`enabledMcpjsonServers`), as `setup.mjs` does.
- **New `autonomous/scripts/json.mjs`:**
  - `create`, `update` and `show` a JSON structure from a sample.
  - The tree comes from `json-tree.mjs`, which builds in Studio Pro 11.15's rules: the singular names Studio Pro
    takes from its Humanizer library, Mendix's reserved words, and the shapes Studio Pro 11.15.0 built itself. No
    Studio Pro 11.15 install is needed to run it.
  - Every sample Studio Pro itself handles cleanly (24 samples, one of them with 97 list names) gives exactly Studio
    Pro's tree. Samples with nulls, empty lists or mixed types are refused.
  - `update` lists the fields added and removed, and the mappings that use the structure.
- **`json.mjs mapping`** (`json-mapping.mjs`), Studio Pro's "Map automatically" without a person:
  - non-persistent entities, an attribute per field, and associations;
  - an import and/or export mapping, all read back;
  - every name is checked before writing, and a failed run removes what it made;
  - a later call reuses the same entities, so the export can follow the import.
- **Proven:**
  - `mx check` is clean on all three versions.
  - At runtime on the Titan Time copy (11.12.2) and the Ameristar copy (11.15.0), the app imported an order message
    through the mapping and exported it back as the same JSON, under a real plan approval (SPB-030).
- **Never trust Studio Pro's own check for mappings.** It passed broken mappings that `mx check` rejected. Run
  `mx check`. The rules are in `tested-limits.md` and `integrations.md`.
- **`model.mjs`:**
  - every model-service request now gives up after 2 minutes with a clear message (one request once never answered);
  - a module made moments ago is found by query when the unit list misses it.
- **Also shipped:**
  - `studio-pro-authoring/scripts/probe-json-structures.mjs`, the probe behind these findings;
  - `test/fixtures/json-structures/studio-pro-11.15.0.json`, the trees Studio Pro 11.15.0 built itself, which the
    tests compare against.
- **`/app-logs/app.log` over MCP:**
  - 11.15.0: readable (it had been empty in an earlier run);
  - 11.12.2: no such route.

## 2.5.1 (2026-11-16)

**Docs only.** What a project must do: nothing.

- `tested-limits.md` records that a copied checkout (a proof copy) must keep a git remote, pointed at a local bare
  repo and never the team server. Without one, Studio Pro 11.15 shows "Oops: Unable to find 'system' property" and
  every MCP call returns 400.

## 2.5.0 (2026-11-16)

**Sessions create and change entity access rules themselves.** What a project must do: nothing.

- **Which changes Claude makes, by version** (tested live in SPB-015 on 11.12.2, 11.12.6 and 11.15.0):
  - 11.12.6 and 11.15.0: every change: add or remove a rule, its XPath, create/delete, add or remove a role,
    default rights, one member's rights. (On 11.12.6 role edits were only tried
    with a rule's single role.)
  - 11.12.2 (Titan Time, WebCoQuote, DataConnect, Purchasing): add a rule, XPath, create/delete, roles. Removing
    a rule, default rights and member rights are refused there and come out as exact Studio Pro steps for Josh.
  - Any other version: every change is a Studio Pro step for Josh until it is tested.
- **New `studio-pro-authoring/scripts/access-rules.mjs`** (read only). `plan` finds the rule by its roles plus
  XPath (`--xpath-has`, `--xpath-is`, `--no-xpath`), never by position, and stops on no match or several,
  listing the candidates; it saves a snapshot and prints one call per operation, or Studio Pro steps.
  `check --snapshot` passes only when the intended change landed, nothing else moved and the error check is clean.
  `--remove-rule`, and `--new-rule` builds an entity's first rule from its own attributes and owned associations.
- **House rules enforced:** `--create true`, `--delete true`, an empty XPath and default rights above None are
  refused on an existing rule without `--exception "<reason>"`; a new rule without an XPath is always refused.
  Removing and re-adding one member is never offered (on 11.12.2 the add lands while the remove is refused,
  leaving a duplicate). On 11.12.6 and 11.15.0, member and default rights calls come with a FALLBACK (remove the
  whole rule and add it back changed), used only if the call is refused.
- **`check` reports** CHANGED, UNEXPECTED, NOT LANDED and MOVED (rule order, information only). `plan` names other
  roles in the rule (ALSO AFFECTS), refuses a change that would duplicate another rule, and saves its snapshot to
  `.claude/state/access-rules-<Entity>-<time>.json`.
- **Gate 2 plans** list access rule changes as Claude's or Josh's steps and have a "Security changes for Josh's
  approval" section. Any change that widens access, including an XPath change that isn't plainly narrower and any
  other role a shared rule covers, stops for Josh even with auto-approve. Reductions are listed plainly.
- `security.md` has a "Creating and changing access rules" section; `tested-limits.md` the per-version table;
  `probe-access-rules.mjs` re-runs the version test (it writes to the model: throwaway or a proof copy only).
- Known limits: for a first rule, an owner-Both association in another module where the entity is the child
  isn't found (add it by hand), and an entity with a generalization is refused.

## 2.4.0 (2026-11-16)

**A lighter suite.** Josh is its only user, so the safety checks are trimmed to what earns its keep and
settings nobody set are fixed values. **Ameristar Orion X, DataConnect and Purchasing:** their `CLAUDE.md` still says Josh
commits himself unless he says "commit as you go"; reword that line, since the suite no longer asks (it wins over the suite
otherwise). Other projects: nothing to do.

- **Commits no longer need Josh's ask.** Claude can commit through `version-control` without being asked; Studio
  Pro's Commit is Commit and Push, so the commit is pushed too. "Commit as you go" is gone. Push, pull, switch and new
  branch still run only when Josh's latest message asks; combining with newer server work still needs "commit,
  pull and push". Hands-off runs and subagents are still refused.
- **The write-time naming check is removed.** `naming.rules` is read only by the Gate 4 reviewer, which checks
  every rule in `rules/naming.json`.
- **One pre-write hook** (`pre-write.mjs`) runs the builder's brief check, the restore point and the which-app /
  checkout-current check, so each Studio Pro write starts one node process instead of three. A crash in the brief
  check or the preflight asks Josh rather than letting the write through unchecked. Mendix hook matchers are
  anchored (`^mcp__mendix__…).
- **The shell-write guard reads only the plain forms** (redirects, cp/mv/rm and the like, Set-Content and the other
  cmdlets, mxcli and mx). It no longer follows .NET file calls, `-EncodedCommand`, links or junctions, PowerShell
  parameter prefixes, xargs, awk or the rarer file tools. `find -delete`/`-exec` is judged by its start folder.
- **Retired settings are no longer recognised** (`mirror`, `workflow.mirror`, `workflow.steps`, `gate1.output`,
  `git.freeRepos`, `screenDemo.mirrorPort`, and the old spellings `mirror.mendixInstall`, `screenDemo.dev`,
  target `"dev"`/`"mirror"`). They are ignored like any unknown key, with no warning. None of the six projects uses them.
- **17 unused settings are now fixed values** (among them `studioProInstall`, `review.pickLevel`, `review.planCritic`,
  `branch`, `launch.*`, `preflight.*`, `screenDemo.dir`, `cloud.environments.*`, `jira.todo`, `nextTask.list`,
  `outward.label`, `commits.ticketKey`). A file that still sets one keeps working; the value is ignored. The README
  lists the fixed values and now documents every `autonomous.*` field.
- **`next-task` is the one skill for taking work**: the project's list, the top To Do Jira ticket assigned to Josh
  ("next ticket"), and a list-mine mode. `next-ticket` and `my-tickets` are removed; their phrases start `next-task`.
- **Shared plumbing:** the cloud skills use one read-only Mendix Cloud client (`lib/mendix-cloud.mjs`); scripts that
  talk to Studio Pro's MCP server outside a session use `lib/mcp-rpc.mjs`; the "wait for the .mpr to settle" step
  is `lib/mpr-settle.mjs`. Deploy API errors now show the request and a 401/403 hint, and
  `studio-pro-authoring/scripts/mcp-call.mjs` labels a failed call `ERROR`.
- **Changelog:** releases before 2.0.0 moved to `CHANGELOG-archive.md`.

## 2.3.1 (2026-11-16)

**Old ticket numbers removed.** Nothing for a project to do, and nothing behaves differently.

- The suite's comments, test names, docs and this changelog no longer cite this repository's old planning tickets or
  its deleted review pages; the ticket board was cleared and numbering starts again. Facts and dates are kept.

## 2.3.0 (2026-11-16)

**"Commit as you go" for a session, and a failed commit that changed nothing doesn't use up Josh's ask**.

**What a project must do on taking this release:** run the upgrade, then `/reload-plugins`. There is no setting: it works
in every project. A project whose own `CLAUDE.md` says Claude commits only when Josh asks each time should drop or
reword that line, or it contradicts the grant.

**What changes:**

- **"Commit as you go."** Once Josh types it in a session ("commit as you go", "commit and push as you go", "commit each
  ticket as you go"), the version-control guard lets a commit (Studio Pro's Commit and Push) through for the rest of
  that session without a fresh ask, and a commit under it spends none of his asks. It covers commit only: push, pull,
  switch and new branch still need his ask, and a commit that would have to combine with newer server work is
  refused, so the session asks him. Only a plain request counts (a polite "can you commit as you go?" is one): not
  another question, a mention, something reported, a quoted line, or one with a catch ("commit as you go but not this
  one", "… don't push"). Any later message of his that holds off a commit or push ("don't
  commit this one yet", "stop pushing", "leave it uncommitted", "ask before you commit") ends it until he says it
  again; in his latest message "hold this one", "leave it for now", "wait", "stop", "hang on" or "not yet" hold that turn too. Only words
  he typed in this session count (not another agent's message, a reminder, a compaction summary, or entries the
  transcript marks as another session's); helper agents and hands-off runs never get it. Core instructions and `version-control` tell sessions
  to commit each finished piece of work after its review and checks once it is said.
- **A Studio Pro step that failed having changed nothing gives Josh's ask back.** A commit, push or pull whose Studio Pro
  half fails with nothing moved (no commit made, the server's branch unchanged, no rebase or merge left open, not a
  clash Studio Pro backed out) leaves his message unspent, so the session can put right what stopped it (for example
  stop the local app) and run it again. A step that got part way still spends it, and so does a Commit window that
  closed with no commit (that is what Josh pressing Cancel looks like) and a failure that may not be over (a window
  still open, a wait that ran out). New `untouched()` in
  `lib/vc-pass.mjs`.

## 2.2.0 (2026-11-14)

**The six git rules ask instead of refusing**.

**What a project must do on taking this release** (a project still on 2.0.x does 2.1.0's steps first, running the first
upgrade itself):

- **Run the upgrade, `/reload-plugins`, then run the upgrade again; commit `.claude/settings.json` and
  `.claude/mendix-project.json`; then run the workspace doctor** until its *git ask rules* section says ok. The first
  run is 2.1.0's script: it installs 2.2.0 and records `"suite": "2.2.0"` but doesn't move the rules. The second takes
  exactly the suite's twelve git rules out of `permissions.deny` and adds them to `permissions.ask`; no other deny entry
  is touched, a `deny` list left empty stays as `[]`, and a further run changes nothing. If the second run refuses
  because `.claude/settings.json` can't be read or written, isn't a JSON object, or its `permissions`,
  `permissions.ask` or `permissions.deny` has the wrong shape, fix the file and run it again; nothing was changed.
  After `/reload-plugins` and until the second run, session start says the rules are still refused outright and the
  doctor warns.
- A project that wants one of the six refused outright keeps (or adds) a deny rule of its own spelled differently from
  the suite's, such as `Bash(git reset --hard:*)` or `Bash(git stash *)`: the upgrade removes only the suite's exact
  spellings (so `Bash(git stash:*)` in deny is always taken out), and the doctor lists the others as information.

**What changes:**

- **`git reset`, `checkout`, `restore`, `clean`, `stash` and `switch` (Bash and PowerShell) now wait for Josh's
  approval at the prompt** instead of being refused, so a plain `git switch <branch>` or `git checkout -b` can be
  approved. Proven live on Claude Code 2.1.325 with a bare `Bash`/`PowerShell` allow (headless `claude -p`): the calls
  weren't run without approval, ran once a stand-in prompt approved them, and weren't run without approval in
  `bypassPermissions` mode either. Per Claude Code's docs (not tried live) an ask rule also holds in auto mode and over
  a hook's "allow", and in `dontAsk` mode the call is refused rather than prompted.
- **Hands-off runs:** a run started with `-Print` (headless) can't approve, so these calls are refused there. A run
  kicked off in an ordinary `claude` window shows the approval prompt and **waits** for an answer, so an unwatched
  window run stops at that point instead of being refused.
- Sessions are told destructive git needs Josh's OK at the prompt (core instructions); in the Mendix checkout a branch
  change still goes through `version-control`.
- The upgrade reports *Git ask rules* (what it took out of deny and what it added to ask; `--check` previews both), and a
  later `REFUSED:` says the rules were changed. It also refuses a `permissions.ask` that isn't a list.
- The workspace doctor's section is now *git ask rules*: it warns on any of the twelve missing from `permissions.ask`
  and, separately, any still in `permissions.deny`. Session start names the rules still denied, and those in neither
  list.
- Renamed: `lib/git-deny.mjs` is now `lib/git-ask.mjs` (`ASKED_GIT`, `ASK_RULES`, `missingAskRules`,
  `leftoverDenyRules`, `moveGitRulesToAsk`; `readClaudeSettings` and `CLAUDE_SETTINGS` unchanged), and session start's
  `denyNote` is `gitRulesNote`. The old names (`DENIED_GIT`, `DENY_RULES`, `missingDenyRules`, `addDenyRules`) are
  removed.

## 2.1.0 (2026-11-13)

**The git guard is gone; six permission rules take its place**.

**What a project must do on taking this release:**

- **Run the upgrade yourself the first time** (in a terminal, or with `!` in Claude Code): the 2.0.0 git guard
  refuses the upgrade script when Claude runs it. Then `/reload-plugins` and **run the upgrade again straight away**:
  the first run is the old release's script and doesn't know the rules, and between the two runs nothing stops these
  git commands. The second run adds the suite's twelve git deny rules to `.claude/settings.json` (it needs GitHub, but
  the rules are written before that read). If it refuses because `.claude/settings.json` can't be read or written,
  isn't a JSON object, or its `permissions`/`permissions.deny` has the wrong shape, fix the file and run it again;
  nothing was changed.
- **Commit `.claude/settings.json`** (with `.claude/mendix-project.json`). The upgrade rewrites it in full (same indent,
  line endings and byte-order mark, but layout re-flowed, duplicate keys collapsed, numbers in standard form), so
  expect a whole-file diff the first time. Where the project has no `.claude/settings.json`, the upgrade creates one.
- **Titan Time: delete `"git": { "freeRepos": [...] }`** from `.claude/mendix-project.json`, then run the workspace
  doctor until it is clean. `git.freeRepos` is retired (only the guard read it), and hands-off runs refuse while any
  retired setting is in the file.

**What changes:**

- **Removed:** the git guard hook (`hooks/guard-git.mjs`, its `hooks.json` entry) and `hooks/look-only.mjs`, which only
  it used. It read every shell command and every script an interpreter ran, and refused 79 script commands in the
  suite's own folder (any script mentioning git and containing words like "exec" or "system"), which skipped checks
  and stalled upgrades.
- **Permission rules deny six git commands that throw away uncommitted model work:** `git reset`, `checkout`,
  `restore`, `clean`, `stash` and `switch`, as `Bash(git <cmd>:*)` and `PowerShell(git <cmd>:*)`. Proven live on
  Claude Code 2.1.325 over allow rules for all git (`Bash(git *)`, `PowerShell(git *)`); per Claude Code's docs a deny
  also beats a bare `Bash`/`PowerShell` allow. Every form of the six is denied, in every repo of the workspace
  (test and side repos too), read-only ones included (`git stash list` was tried), and a deny can't be approved at the
  prompt: do a branch change elsewhere by hand outside Claude, or in the checkout through `version-control`.
- **Not in the list:** other git that discards work (`git rm -f`, `git checkout-index -f`, `git read-tree -u`), which the
  old guard refused, is no longer stopped.
- **Commit, push and other git are not refused by the suite.** In the Mendix checkout, raw `git commit`, `push`
  (force included), `merge`, `rebase` and `branch -D` are no longer stopped by a hook. A command the project's own
  allow rules cover runs without a prompt: Titan Time, WebCoQuote and DataConnect allow bare `PowerShell` (so git
  through PowerShell runs unprompted; through Bash it prompts), Brookfield, Ameristar and the starter allow bare `Bash`
  and `PowerShell`. The project's own rules say when Claude commits; add a project deny rule if you want more stopped.
  `version-control` (guard-vc) and the command-write guard (guard-exec) are unchanged.
- **Not caught by the rules:** git with any option before the command (`git -C <path> …`, `git -c x=y …`,
  `git --git-dir=… …`), git by its full path or as `git.exe`, git inside `bash -c`, and git run from a script.
- **A rule counts only when written exactly** as the suite writes it (`Bash(git reset:*)`); a project's other spellings
  (`Bash(git:*)`, `Bash(git reset *)`) are kept and the suite's are added alongside.
- **Upgrade:** the project file is checked and the deny rules are written before anything else, whatever the install's
  source, so test copies that load the suite from a folder get them too. A later `REFUSED:` line then says the deny
  rules were added rather than "Nothing changed".
- **Session start** names missing rules (or says they can't be checked when `.claude/settings.json` is unreadable) in a
  workspace with a project file. The **workspace doctor** has a new *git deny rules* section; it warns, and the doctor
  exits 1, until all twelve are in the shared `.claude/settings.json` (rules in `settings.local.json` don't count).

## 2.0.0 (2026-11-13)

**The mirror is retired, and every project runs the same six gates**.

**What a project must do on taking this release:**

- Run the workspace doctor (`workspace-doctor.mjs`). Its new `== settings ==` section names each retired setting
  still in `.claude/mendix-project.json`, and any setting makes it exit 1 (its `== mirror ==` check is gone). A
  session Josh drives reads past them; **a hands-off run refuses until every retired setting and every old spelling
  the doctor names is gone** (including `screenDemo.dev`, `screenDemo.target: "dev"`/`"mirror"` and
  `mirror.mendixInstall`). The retired settings: `workflow.mirror`, `workflow.steps` (gate renames), the whole
  `mirror` block (move `mirror.mendixInstall`, if set, to the new top-level `studioProInstall`),
  `screenDemo.mirrorPort`, `gate1.output`, and `"mirror"` in `workflow.skip`.
- Finish or park any hands-off ticket before upgrading: its recorded gate results (no version marker) and any
  `**mirror** approved` line no longer count, and the mirror's `ticket/<id>` branch is left for you to delete.
- If the mirror's nightly check was on, delete its scheduled task
  (`schtasks /Delete /TN "mendix-agentic nightly - <name> <hash>" /F`) and `%LOCALAPPDATA%\mendix-agentic\nightly\`:
  nothing removes them any more.
- Screen demos: `screenDemo.target` is `"app"` or `"deployed"`. In a session Josh drives an old `"mirror"` reads as
  `"app"` and an old `"dev"` (with its `screenDemo.dev` block) as `"deployed"` (`screenDemo.deployed`); a hands-off
  run refuses until they are renamed. Saved demo scripts written for the mirror or `dev` sign in with `signIn()`
  instead of `go(…, {user, role, case})` (which now throws) and use `resolveDeployedBase`/`deployedClickAllowed`
  (`resolveMirrorBase`, `resolveDevBase`, `ensureMirror`, `stopMirror`, `devClickAllowed`, `MIRROR_CHROME_CSS` and
  `startDemo`'s `askedFirst`/`chrome` are gone). A
  deployed address must be `<cloud.subdomain>-<environment>.mendixcloud.com` (never production, prod, prd or live; a
  `*.mendixcloud.com` address needs `cloud.subdomain`) or `<app>-sandbox.mxapps.io`.
- Set `allowRunApp: true` where local screen demos, Gate 5's comparison with the approved design, and before/after
  pictures of a styling change are wanted. Without it Gate 5 lists the screens for Josh to look at.
- Install Playwright once per machine into `%LOCALAPPDATA%\mendix-agentic\playwright` (or `MENDIX_PLAYWRIGHT_DIR`); the
  first screen demo without it stops with the exact commands.
- Move the project's mirror folder to the 30-day holding folder and archive its GitHub repo; remove any
  `git.freeRepos` or `preCommit.checks` entry that points at it, and any `workflow.rules` file inside it; rewrite the
  project's own `CLAUDE.md` rules for six gates and no mirror.
- Fonts in Gate 1 designs are inlined from the checkout's `deployment/web`, which exists once the app has run
  (normal-style faces of weight 300–700; `--all-fonts` keeps the rest).

**What a project gets:**

- **Six gates, numbered the same everywhere:** 1 understand, 2 plan, 3 build, 4 review, 5 prove, 6 summary. Skills
  renamed: `gate-4-build` → `gate-3-build`, `gate-5-review` → `gate-4-review`, `gate-6-verify` → `gate-5-prove`,
  `gate-7-summary` → `gate-6-summary`. `gate-3-mirror` is gone. Projects can no longer rename gates; `workflow.skip`
  can still drop the plan stop (`"plan"`).
- **Gate 1 is always a local page** (`work/gate-1/<TICKET>.html`, built by `build-gate1-page.mjs` from
  `work/gate-1/<TICKET>.json`): the plain-language summary, a true-to-life design of only the part of the screen that
  changes (visible changes only), and the open questions, each with its recommended answer preselected, "Not sure,
  ticket it" and its own comment box, each design with a pick and its own notes, and one Copy answers button (the
  text is selected for Ctrl+C when the clipboard is refused). The page is rebuilt each round with only the chosen
  design and the questions still open, until Josh approves.
- **Designs match the app:** built from the app's compiled theme (`compile-theme.mjs`) and the exact markup Mendix
  renders (`gate-1-understand/reference/widget-markup.md`), each in its own frame, with realistic data and working
  tabs, group boxes, combo boxes and popups.
- **Design levels:** before a visible change Claude asks for a level in one line, with a recommendation, unless Josh
  named one: 1 the design he describes, 2 three or four options, 3 two to four helpers drawing six to eight, 4 five to
  seven helpers drawing ten to fifteen (`workflows/design-options.js`, `level` 3 or 4; directions that come back empty
  are redrawn with `rerun` and `firstId`). The old design-options comparison page is gone.
- **Auto-approve:** "Approved, auto-approve" at Gate 1 is recorded in `work/gate-1/<TICKET>.json`
  (`approval.answer: "approved-auto-approve"`, current round only) and Gate 2 writes `Auto-approve: yes`: the plan and
  the review level go through without stopping, unless the plan finds something Gate 1 never mentioned (who can see
  or change what, data deleted, a design that can't be built as approved). The summary stop and Josh's word before a
  commit are unchanged.
- **The page refuses bad input instead of guessing:** design and question ids are plain and unique, text is one line,
  an approval must be exactly the recorded shape, and each design runs in a sandboxed frame that cannot touch the page
  around it.
- **Gate 5 proves against the approved design:** the real app's screenshot beside the Gate 1 design on
  `work/prove/<TICKET>.html`, with each difference named. A styling change lists every page it can reach
  (`gate-5-prove/scripts/style-reach.mjs`, from the theme diff and the model on disk), with before and after pictures
  where `allowRunApp` is on. Its known misses are listed in the script and the skill as "check by eye".
- **Hands-off runs:** one approval (the plan), no mirror phase. An approved plan's approval section can only be
  written by the review page. In a workspace with `autonomous` set, in any session, the hook refuses Edit/Write to a
  plan's `## Approvals` section, and any shell command naming `work/plans` other than a plain read (no `;`, `&`, `|`,
  `>`, backtick or `$(`) while a plan there has approvals; any other change to the plan voids the approval. Gate
  results carry a version marker; results recorded before this release never count.
- **Gate 6 cleans up:** it removes the ticket's `work/gate-1/` and `work/prove/` files; git history keeps them.
- **Upgrading checks settings:** the upgrade-suite skill's mirror-engine step is replaced by a doctor run.
- **Removed:** the mirror engine, its checks, nightly run and port hooks, the styling fast lane, and the write hooks
  running on every shell command.

Older releases (1.x and the mendix-starter history before 0.9.3) are in `CHANGELOG-archive.md`.
