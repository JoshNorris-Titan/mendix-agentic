# A new Studio Pro release: from install to a suite release

What to do when Mendix puts out a Studio Pro release the suite has no row for (SPB-262). It ends with a row in
`plugins/mendix-agentic/lib/studio-pro-versions.mjs` that a run on that version backs up, and a suite release that carries it.

Commands run from the repository root, on **studio-box-2** (it has the base test app). `11.19.0` stands for the new version
throughout. A step ends when its **Done when** is true; if it isn't, stop there, and write what happened in the ticket.

Until step 7 is out, projects on the new version aren't broken: a version with no row takes the careful route everywhere.

## 0. See what is missing, and file a ticket

```
node planning/tools/new-releases.mjs
```

It lists Mendix's releases from 11.12.2 up and says `NO ROW` beside each one missing. Exit 1 means some are missing, 2 that
the list couldn't be read (which says nothing about new releases). The `now` skill says the same in one line, from an answer
refreshed once a day, and says when that answer is over a week old; the command then says what goes wrong.

- A new release is **a ticket, not an automatic install**: `node .claude/skills/ticket/ticket.js new --title "Prove and support
  Studio Pro 11.19.0" --type story --priority P2 --epic SPB-253`. One ticket may cover several patches. SPB-259 is a model for its criteria.
  Then `node .claude/skills/ticket/ticket.js set <ticket> status=in-progress`.
- Read the release notes, `https://docs.mendix.com/releasenotes/studio-pro/11.19/`, and note in the ticket anything about Maia, MCP,
  version control, `mx`, Java, sign-in, saving or security, and every known issue that would stop a project upgrading.
- **12.x** is outside this recipe and SPB-253. The command mentions it once it exists; it gets a ticket of its own.
- If the epic is closed, leave `--epic` out.

**Done when** there is a ticket, in progress, with the points to watch.

## 1. Install it

About 0.7 GB to download and 1.5 GB installed; keep 10 GB free. Installing needs administrator rights. If the session has none,
the Windows prompt is Josh's to answer. Check first (PowerShell; `True` means it has them):

```powershell
([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrators')
```

In PowerShell, one version at a time:

```powershell
$v = '11.19.0'; $dir = "$env:TEMP\studio-pro-$v"; New-Item -ItemType Directory -Force $dir | Out-Null
$setup = "$dir\Mendix-$v-Setup.exe"
curl.exe -fL --retry 3 -A release-check -o $setup "https://artifacts.rnd.mendix.com/modelers/Mendix-$v-Setup.exe"
Get-AuthenticodeSignature $setup | Format-List Status, @{ n = 'Signer'; e = { $_.SignerCertificate.Subject } }
```

Go on only when `Status` is `Valid` and the signer is Mendix (11.18.0's installer says `CN=Mendix Technology B.V.`). Then:

```powershell
$p = Start-Process $setup -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/NOCLOSEAPPLICATIONS','/SP-',"/LOG=$dir\install.log" -PassThru
$p.WaitForExit(900000); $p.ExitCode
& "C:\Program Files\Mendix\$v\modeler\mx.exe" --help
```

It takes 2 to 3 minutes and closes nothing that is open. If it goes past 10, a box is waiting behind the silent switches: 11.14.0
showed "Eclipse Adoptium 25 (x64) failed; code 1603" because that Java was already there, and *Ignore* let it finish. Look at the
screen and `install.log`; don't stop the installer half way. Afterwards delete `$dir`, and note in the ticket anything else it
added (11.18.0 brought the Mendix CLI) and whether the Java folders in `C:\Program Files\Eclipse Adoptium` changed.

**Done when** the installer's exit code is 0 and `C:\Program Files\Mendix\11.19.0\modeler\mx.exe --help` prints its list of commands (its own
exit code is 1 for `--help`, on a good install too).

## 2. Make its test app

1. Add the version **at the end** of `VERSIONS` in `planning/tools/make-version-app.mjs`, even when it is a patch of an older
   version: a version's ports come from its place in that list, so putting it in the middle moves the others'.
2. Make the app and open it once:

```
node planning/tools/make-version-app.mjs 11.19.0
node planning/tools/smoke-version-app.mjs 11.19.0 --pane --evidence planning/reviews/<ticket>-evidence
node --test planning/tools/make-version-app.test.mjs planning/tools/apps.test.mjs
```

The first copies the base app (`~/Mendix/throwaway-base`, saved in 11.12.2), converts it with the new version's own `mx convert`,
checks it, and gives it its own local remote, ports and `apps.json` entry. The second opens it, saves the connection's tool list,
reads the errors through the connection and in Studio Pro's Errors pane (it takes the mouse for a few clicks), and closes it.

- **"needs to be converted" on first open**, though it was just converted (11.16.0 and 11.16.1 did this): open it with
  `powershell -File planning\tools\open-app.ps1 -App throwaway-11.19.0`, choose *Convert in-place*, close it, commit in
  `~/Mendix/throwaway-11.19.0`, push to its own `origin`, and run the smoke test again. Note it for the upgrade skill.
- **`CHECK` though every count is 0 errors:** the line says why (`NOT SETTLED`, or the *Check now* button wasn't found). Nothing was learnt; run it again.
- **CE6208 or CE9803** is a wrong Java path in that version's own settings, not the app (SPB-202, SPB-216).
- **A Sign In box:** *Cancel* or *Sign In Later*. Never type in it.
- **Starting again:** `make-version-app.mjs` never replaces an app. Close it, look at the folder and its `-remote.git`, delete both, and run it again.
- **No base app on this machine:** copy `throwaway-base` and `throwaway-base-remote.git` from studio-box-2 into `~/Mendix`, and add this machine
  to `throwaway-base`'s `hosts` in `apps.json`. If it is lost, SPB-255's notes and `fill-version-base.mjs`'s header say how it was made.

**Done when** the smoke test ends `clean`, `pane 0 Errors`, `closed true`, exit 0.

## 3. Compare it with the nearest proven version

Before the long run, so its answers are read knowing what changed. Compare with the version just below it in number (for a patch, the one it
patches), and with the newest one too when that is another. `planning/reviews/spb-255-evidence/` has the tool lists up to 11.18.0, a later version's
is in its own ticket's evidence:

```
git diff --no-index planning/reviews/spb-255-evidence/11.18.0.tools.json planning/reviews/<ticket>-evidence/11.19.0.tools.json
```

- **A new or renamed tool** that changes the app must be added before the version gets its row: to `MODEL_WRITE_TOOLS` in the suite's
  `hooks/lib.mjs`, and to the tool names in `hooks/hooks.json`. The hooks know tools by name, so one they don't know gets no restore point and no error check.
- **A new script command or handler** is sorted into read or write in `lib/lisp.mjs` (`READ_COMMANDS`, `WRITE_COMMANDS`) or
  `lib/handlers.mjs` (`KIND`). Until then it counts as a change, so nothing is missed: the cost is a restore point and a whole-app error
  check after what may only be a read, and a read-only agent is refused a script with that command. (Only 11.15.0 and 11.17.0, in `LOOSE_HANDLERS`, let an unknown handler
  through as no change.) A name that starts with `vc_` or `browser_` is sorted by that alone: look at a new one yourself.
- The tool list names neither handlers nor commands. **Handlers:** step 4's `reads/jobs` fails on one nobody has sorted, and names every
  one in the run's `.json` when it passes (the `.md` cuts the list short). Asked by hand just after Studio Pro opened, the list was one short.
  **Commands:** Studio Pro gives no list. Look in the release notes, and in the hints of its answers.
- **A kind of connection that is neither `ped_*` tools nor one script tool** is a bigger job. Split the ticket.
- Compare `mx --help` and `mx <command> --help` for `check`, `convert` and `module-import` between the two versions.

**Done when** the differences, or "none", are in the ticket's Notes.

## 4. Prove it

Commit first: a run's results count only for the commit they were made on. It takes 25 to 30 minutes, uses the mouse and keyboard
for its last parts, and needs that Studio Pro version closed. Studio Pro on other versions can stay open.

```
node planning/tools/prove-version.mjs 11.19.0
```

It opens the test app, tries every job the suite does, puts the app back, and writes `planning/reviews/version-runs/11.19.0.md`
and `.json`, with a **suggested row**. If it was killed, `--restore` puts the test app back.

**Running some of it again.** This repository's Stop hook commits at the end of every turn, and a result belongs to the commit it was made on:

- `--resume` goes on with the parts that have a `not run`, only on the same commit; after any commit it is refused. (It doesn't try a fail again.)
  So use it within the turn that started the run, or do the runs in a worktree with no branch (`git worktree add --detach <folder>`), where the hook commits
  nothing; then copy the results into your branch.
- `--parts <a,b>` runs the parts named (`--list` names them). On the whole run's commit it puts the answers in the whole result. On another
  commit it writes `11.19.0-partial.md` beside it, and there a later commit's `--parts` replaces the earlier one's answers: name every part you still need in one run.
- A `not run` or a fail counts as settled when that check passes in `-partial`; the other parts there say `not run` because they weren't
  asked for. Take the fact it answers from its suggested row. This settles steps 4 and 5 only: step 6's whole run must have every answer itself.

How it ends: exit **0**, every check passed or isn't possible there, and nothing differs from the table; **1**, a fail, a check
not run, a warning, or a difference; **2**, refused before it began (the message says why). A version with no row can't differ.

Read every line that isn't `pass`:

| Result | What it means | What to do |
|---|---|---|
| fail | tried, and it went wrong | step 5 |
| not possible | Studio Pro says it can't, or the suite has no way to do it there | check the words really say so, then a limit in `tested-limits.md`, unless it is there already; `sharing/route` is explained below |
| not run | nothing was learnt | find out why and run that part again (above); it never counts as working |

Then the whole ticket with nobody watching, the only proof that turns `handsOff` on. It uses Claude usage:

```
node planning/tools/prove-hands-off.mjs 11.19.0 --out-of-date
```

`--out-of-date` leaves the action files Studio Pro rewrites by itself as they were, as in a real project, and passes only when
the run kept every one of them out of its commit. If Studio Pro rewrites none on this version, it ends as a fail that says "rewrote no action
file ... nothing to prove", before the ticket starts: run it again without the flag, and don't record `false` for that.

It takes 10 to 13 minutes (it stops itself at 35), and exits **0** for a pass, **1** for a fail, **2** when refused before it began. After a run
that was killed, `node planning/tools/prove-hands-off.mjs 11.19.0 --restore` stops what it left and puts the test app back.

`directCommit` is `true` in the suggested row only when the suite's own commit went over the connection and arrived: `sharing/direct` runs
`vc.mjs commit` from a copy of the suite whose table lets this version take that route. Calls to `vc_commit` and `vc_push` that work
when made by hand prove nothing about it, since they land on every version that has them once the Sign In boxes are declined. `not run`
there means no answer in time: look at the box, and run `--parts sharing` again. `sharing/route` tries what Claude itself is told to do,
`vc_commit` then `vc_push` with the suite's guard asked before each; it is "not possible" until the version's row says `directCommit: true`, so
step 6's full run is the one that tries it.

`returnType` and `position` are `null` in the suggested row, and stay so, where the connection is `script`: they say how the `ped_*` tools want them.

Both `handsOff` and `moduleUpdate` are `null` in the suggested row, because `prove-version` doesn't try them. `null` means nobody has
tried it, and the suite then doesn't use it; `false` is for something tried that doesn't work there (the first four rows also
have `false` for a few things never tried; the suite treats both alike). So `handsOff` becomes `true` after a
passing run, `false` after one that showed it can't work, and otherwise stays `null`. `moduleUpdate` stays `null` until `marketplace-update` has been proven on that version by itself
(as SPB-191 did on 11.17.0), on a copy.

Commit both results.

**Done when** `prove-version` has run to the end with 0 not run (or each one settled in `-partial`), every fail is written in the ticket for step 5, and the hands-off run has
passed or its failure is written down.

## 5. Fix what failed

For each fail, in this order:

1. Run that part again alone. A timing failure on a busy machine goes away; a real one doesn't. One that comes and goes is still a finding.
2. Fix it in the suite with a test, using the live answer as the fixture. **Never compare a version number in the code:** ask
   the table (`fact(version, "...")`). If no fact covers the difference, add one to every row. A test fails on a version compared anywhere else.
3. If it can't be fixed, write it in `plugins/mendix-agentic/skills/studio-pro-authoring/reference/tested-limits.md`, with what to do instead.
4. Work that isn't about this version gets its own ticket.
5. A fail that stays, as a limit or a ticket, gets an entry in `EXPLAINED` in `planning/tools/prove-version/core.mjs`, under the version:
   the key is `<part>/<check>`, `match` is a pattern for the words this fail comes with, and `why` names the limit or ticket. A fact the
   table holds differently from the run on purpose is keyed by the fact's name, with the run's `value`. Match closely: a different fail
   must still come out as `NOT EXPLAINED`. An entry only puts the reason in the report. The check still counts as a fail and the
   exit code is still 1. Take the entry out when the ticket is fixed.

Commit, then run the parts that failed again (`--parts`), and the same parts on the nearest version already in the table, to show the fix
broke nothing there (with `--out <a folder in the ticket's evidence>`, so that version's own results stay as they are). The full run on the final code comes in step 6.

**Done when** each fail is fixed, or is a written limit or a ticket with its `EXPLAINED` entry.

## 6. Put in the row

1. Add the row to `VERSIONS` in `plugins/mendix-agentic/lib/studio-pro-versions.mjs`, from the run's suggested row, in version order.
   Keep `null` for what no run answered: unknown is careful, a guess isn't. Never copy a neighbour's row, and never set `directCommit` to
   `true` from `vc_commit` and `vc_push` called by hand, only from `sharing/direct` passing with the suite's own commit in its answer. `evidence` names the ticket and what was proven.
   If the release notes have something an app should know before it moves to this version, add it to `WARNINGS` in the same file: the upgrade skill says it.
2. Run the tests (`node --test plugins/mendix-agentic/test/*.test.mjs`, then `node --test planning/tools/*.test.mjs`). Some hold the list of proven versions, or use a version as an example
   of one with no row, on purpose: update them by hand, from the evidence. Found by adding trial rows (2026-12-23), in `plugins/mendix-agentic/test/`:

   | Test file | Breaks when |
   |---|---|
   | `studio-pro-versions.test.mjs` | always: the versions' answers, the versions with no row, side by side |
   | `planning/tools/supported-versions.test.mjs` | always, until the README's line on supported versions is updated |
   | `instruction-texts.test.mjs` | always: the versions for each kind of error check. Just above it, the sentence in `expressions-and-errors.md` on which versions are proven with `ped_check_errors`: change both when the new version has that tool |
   | `side-by-side.test.mjs` | `sideBySide` is true |
   | `hands-off-1117.test.mjs` | `handsOff` is true |
   | `direct-vc.test.mjs` | `directCommit` is true: the refusal names the proven versions |
   | `mf-build.test.mjs` | the connection takes documents: the refusal names the newest version of each form |
   | `lisp.test.mjs`, `hooks.test.mjs`, `vc-connection.test.mjs`, `access-rules.test.mjs`, `check-all.test.mjs` | never by themselves: add the version where they list each one's answer. `access-rules` also holds `security.md`'s table |

   A version with no row is played by a made-up one (`11.12.99`), so a new release never takes an example away.

   Anything else that fails is a finding, not a list to update.
3. Update what people read: the supported versions in `plugins/mendix-agentic/README.md`, `tested-limits.md`, and `planning/research-notes.md`
   (then `node planning/tools/build-research-notes.mjs`). Search the suite's `.md` files for the previous newest version
   (`git grep -n "11\.18\.0" -- plugins ':!*CHANGELOG.md'`) and add the new one where the sentence is true of it. Do the same for the
   number of versions (`git grep -n "all 16\|16 versions\|16 releases\|16 in all" -- plugins planning/research-notes.md CLAUDE.md`, with the number there is now), and add the version to
   `planning/reviews/version-runs/README.md`. A patch below the newest version is already inside a range like "11.17.0 to 11.18.0": check that the sentence is true of it.
4. Commit, then run it all once more on the code that will be released:

```
node planning/tools/prove-version.mjs 11.19.0
node planning/tools/new-releases.mjs
```

Commit the result by itself: the run counts for the code only while nothing in `plugins/` changes after it.

**Done when** the first ends with 0 not run and no warning, and either exits 0, or exits 1 with a reason from `EXPLAINED` beside every
fail and every `DIFFERS` line and `NOT EXPLAINED` nowhere; and the second says `in the table` beside the version (its exit code is 1 while any
other release is missing).

## 7. Release

1. A fresh reviewer with none of this session's context reviews the diff; settle what it finds.
2. Release the suite as *Releasing* in `plugins/mendix-agentic/README.md` says: lock, version, changelog, all three sets of tests,
   commit, tag, `main`, `release`, tag, unlock. The changelog says the version is now supported, its limits, and any Mendix known issue
   that should stop a project from upgrading.
3. Check it is out: `git ls-remote origin refs/heads/release` names the tag's commit.
4. Put the evidence in the ticket and close it with the `finish` skill.

Projects take the release themselves, and moving a project to the new Studio Pro is that project's own decision, not part of this.

**Done when** `release` carries the row, the ticket is done, the test app is closed and clean, and the installer is deleted.
