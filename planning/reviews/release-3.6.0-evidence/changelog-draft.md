# Draft: the next release's changelog (not released)

Suite: next free version after 3.5.0 (the Portal session plans 3.6.0: whoever is second takes the next). Starter: next patch, `^3.5.0`.
Before release: compare with `git diff <3.5.0's commit> main -- plugins`, then a fresh reviewer.

## Suite

**What a project must do:** nothing beyond the update and a new session, except where one of these fits:
- **An app with the starter:** the upgrade to this release still runs the old script, so it answers `REFUSED: ... installed at <version>-<letters and digits>` one last time, though the suite has moved. Run `/reload-plugins`, then the upgrade once more.
- **Before moving an app to a newer Studio Pro:** merge the branches you still want first. The move can write most of the model anew, and other branches then clash with it.

- **Each Windows user needs a saved git sign-in for the Mendix server.** Commit, pull, switch and branch no longer let git open a sign-in window half way; without a saved one they stop at once.
- **A project rule that starts the app with `mendix_app` in a hands-off run** has to use `run-app.ps1` or `app-run.mjs`.
- **A project script that reads `check-all.mjs`'s saved state:** it is in `.claude/state/last-check.json` now, no longer in `last-check-id` or the ledger.

On 11.12.2, 11.12.3, 11.12.4, 11.13.0 and 11.14.0 a change isn't on disk until it is saved; the suite says so after each write and saves it.

**Every Studio Pro release from 11.12.2 to 11.18.0 is supported, 16 in all (SPB-257, SPB-258, SPB-259, SPB-260, SPB-261)**
- New: 11.12.3, 11.12.4, 11.12.5, 11.12.7, 11.12.8, 11.12.9, 11.13.0, 11.14.0, 11.16.0, 11.16.1, 11.17.1 and 11.18.0, each by its own run on a test app; 11.18.0 also on a copy of a real project moved from 11.15.0. The suite knows how each one saves, checks errors, takes access rules and takes a new microflow. `tested-limits.md` has the table.
- Hands-off runs work on all 16 (SPB-261), 11.15.0 included, where they used to be refused. Each was shown by one small ticket on a test app: a flow and its unit test, committed through git. A project still switches them on itself.
- Two apps can be open side by side on all 16. On 11.17.0, 11.17.1 and 11.18.0 commits and pushes go over the connection with no window; on 11.18.0 that was seen to take an app with an error in it, where the Commit window would stop (not tried on the other two), so check for errors first. On 11.17.1 and 11.18.0 the second Studio Pro can show a Crash Report box, and can't be closed until someone closes that.
- On 11.12.3 and 11.13.0 an access rule is changed by retiring the old one, and a retrieve's range is set in Studio Pro. On 11.16.0 and 11.16.1 Claude can make a Java action and compile it. On 11.18.0 nanoflows and rules are made over the connection, with no Convert step.
- The Marketplace update that keeps a project's changes is still proven on 11.17.0 only.

**Hands-off runs**
- Files Studio Pro writes again by itself as the app starts (generated Java and JavaScript actions) stay out of a ticket's commit (SPB-299). `commit.mjs` puts back the ones only a start changed, keeps a copy and names them (`SET ASIDE`). Not in an app with its whole model in one file, nor when the app was started by hand: there they are committed whole, with a note. A file the ticket changed is always committed whole, and text a start dropped from it is named. After a failed push, run `commit.mjs` again.
- `gate-result.mjs code-reviewer green` saves the app first when Studio Pro has it open (SPB-301). If that can't be done, the result is green with a note, or red when a window the save opened may still be open: close it with Cancel and run the command again. If it writes any file besides the `.mpr` (in an app with everything in its `.mpr`: any change), the result is red and names the files, since nobody reviewed them. Give the command 300 s.
- In such a run `mendix_app` directly may only ask for status or stop.
- Parking a ticket keeps its commits too, and prints the command that brings them back.

**Unsaved documents (SPB-301)**
- A document open in Studio Pro and changed by a suite script can be cleared with one command, where it used to block every commit. Studio Pro goes on counting it as unsaved, with Save All greyed out. `save-app.ps1 -ForCommit` clears that: it answers the commit's own question Save and continue, checks that the app's file changed, and cancels the commit. Refusals that say UNSAVED give that command.
- It takes back the ignore lines Studio Pro adds to `.gitignore` as that window opens. A commit through Studio Pro's own window still takes them along.
- Starting the app answers the same question Save and continue and names the documents. **This saves your own unsaved edits in them too.** A question that was already open is left alone, and the app isn't started.
- Parking a ticket keeps a copy of every changed file it takes away.

**Commit, pull and push (SPB-294)**
- A commit that has to combine with a colleague's work says at once what Studio Pro did, instead of waiting five minutes. If "Rebase complete" closes without pushing, the suite pushes with Studio Pro's own Push, never forced.
- "Not pushed" is only said when the server confirms it. A slow server is waited for and asked twice; no answer is never reported as "the server moved".
- A commit exits 0 only when git proves it was made, is on the server and left no file behind, and no window was seen left open. When Studio Pro can't be looked at, or a file changed again since, it says so in a note.
- When the server refuses a push, Studio Pro's box about it stays open after `vc.mjs`: press Close.
- When the Mendix server can't be reached, the message also names a missing or expired git sign-in, or only the real cause when git says which it is. A merge step refused over unsaved changes gives the command that saves them.
- Creating a branch can no longer move one that already exists on a slow server.
- **Fixed:** a changed `CLAUDE.md` or `.claude` file could slip into a commit when it was the first changed file git listed.

**A clean error check soon after Studio Pro opens is no longer taken at its word (SPB-293).** Its checker can say "no errors" before it has looked. Until it is shown to keep up, a clean answer is compared with `mx check` on the saved app: about 12 to 37 s per change at first, then up to 3 s after a write. A reopened Studio Pro's answers are no longer called stale.

**Turning a microflow into a nanoflow, and back**
- Works on 11.16 to 11.18, but not for the flows tried in an imported Marketplace module on 11.18.0 (SPB-292); it used to stop with "no App Explorer rows". The flow is found by its own id, so one of the same name is never converted.
- Another window coming in front is coped with, three tries in all; one of Studio Pro's own windows stops it at once. Leave the machine alone while a convert runs.
- Avoid log steps in such a flow: on 11.18.0 the log node name is lost and has to be set again.

**Pages changed by a script on 11.17 and 11.18** are kept and compared, their own settings included, and `page-guard.mjs revert` gives what to send to put one back. Layouts and snippets aren't kept, and a change inside a `let` is refused. A script whose page can't be told is refused. `revert` stops if the page was changed again since.

**Closing Studio Pro no longer loses an unsaved edit while it still answers (SPB-303)**
- Every close the suite makes in a hands-off run or with `revive.mjs` answers Studio Pro's save question Save, never Discard, names each document, and gives the save up to 4 minutes (`close-app.ps1`: 5).
- `revive.mjs` stops it by force only when it doesn't answer for 60 seconds, or its windows have all gone while it runs on. It says which, and that any unsaved edit is lost. A Studio Pro busy for over a minute with no save question showing counts as not answering.
- One that still answers is left open and nothing is reopened: the message says what holds it, with the text of that window, such as a failed save's error. A hands-off run then waits for a person. `revive.mjs --no-force` still answers nothing.
- One in another Windows session (a run over ssh) is neither asked nor stopped, and one whose windows can't be seen is left open.
- `close-app.ps1` and `commit.mjs` can take over 5 minutes: give them a time limit of 10. `revive.mjs` takes about 48 minutes at worst (52 with `--model-service`; a hands-off run's own close adds about 5).
- **Fixed (SPB-302):** a mouse hint was taken for Studio Pro's main window, so a save was refused with "Studio Pro has a dialog open", and a request to close could go to the hint.

**Upgrades**
- The check before a Studio Pro upgrade says how much of the model the move writes anew and which branches git doesn't see as merged, names a version's known warnings (11.17 and 11.18: client certificates; 11.18: mail servers with their own certificate), and says a line each what works now and isn't proven on the new version.
- An app with the starter upgrades cleanly (SPB-274): `3.5.0-c8a6225ef04e` is read as 3.5.0, and a starter left behind moves too.

**The shell checks also cover the Monitor tool (SPB-296).** A command run through it gets the same answer as through Bash, or a stricter one: commits, pushes, conversions and Portal changes are refused there. So are `save-app.ps1` and `mx` commands not known to only read. A loop that only reads a plan is allowed.

**More of the connection's extra jobs count as changes to the app** on every version but 11.15.0 and 11.17.0: translating in bulk, resetting translations, and any job the suite doesn't know get the restore point and the error check.

**Not tried live:** a hands-off run that makes a screen, layout or mapping, converts a flow, commits through Studio Pro on the versions added here, forces a real Studio Pro to stop, or runs on an app with its whole model in one file; Windows users with a saved Mendix sign-in.

## Starter

**What a project must do:** nothing. It needs no newer suite than before (`^3.5.0`).

**Changed (SPB-262):** the setup steps go by what the Studio Pro connection takes, not by 11.12 or 11.15, so they hold on every version the suite supports. The whole-app error check has the form for 11.17.0 and later too. Whether a migration's batch range can be set, and how an access rule is removed, come from the suite's own answer for the project's version.

**Fixed:** installing the Unit Testing module goes by whether the connection has the install tool, not by the Studio Pro version.
