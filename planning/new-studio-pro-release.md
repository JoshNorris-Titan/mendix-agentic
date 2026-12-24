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
refreshed once a day; if the read has been failing for a while `now` can't tell, so run the command when in doubt.

- A new release is **a ticket, not an automatic install**: `node .claude/skills/ticket/ticket.js new --title "Prove and support
  Studio Pro 11.19.0" --type story --priority P2 --epic SPB-253`. One ticket may cover several patches. SPB-259 is a model for its criteria.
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

**Done when** the exit code is 0 and `C:\Program Files\Mendix\11.19.0\modeler\mx.exe` runs.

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
- **CE6208 or CE9803** is a wrong Java path in that version's own settings, not the app (SPB-202, SPB-216).
- **A Sign In box:** *Cancel* or *Sign In Later*. Never type in it.
- **Starting again:** `make-version-app.mjs` never replaces an app. Close it, look at the folder and its `-remote.git`, delete both, and run it again.
- **No base app on this machine:** copy `throwaway-base` and `throwaway-base-remote.git` from studio-box-2 into `~/Mendix`, and add this machine
  to `throwaway-base`'s `hosts` in `apps.json`. If it is lost, SPB-255's notes and `fill-version-base.mjs`'s header say how it was made.

**Done when** the smoke test ends `clean`, `pane 0 Errors`, `closed true`, exit 0.

## 3. Compare it with the newest proven version

Before the long run, so its answers are read knowing what changed. `planning/reviews/spb-255-evidence/` has every earlier version's tool list:

```
git diff --no-index planning/reviews/spb-255-evidence/11.18.0.tools.json planning/reviews/<ticket>-evidence/11.19.0.tools.json
```

- **A new or renamed tool, command or handler** must be sorted into read or write before anything runs: `lib/lisp.mjs`
  (`READ_COMMANDS`, `WRITE_COMMANDS`) and `hooks/guard-handlers.mjs`. An unsorted write could skip the restore point and the error check.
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
and `.json`, with a **suggested row**. If it stops part way, run it again with `--resume`; if it was killed, `--restore` puts
the test app back. `--parts <a,b>` runs some parts (`--list` names them).

Read every line that isn't `pass`:

| Result | What it means | What to do |
|---|---|---|
| fail | tried, and it went wrong | step 5 |
| not possible | Studio Pro says it can't | check the words really say so, then a limit in `tested-limits.md` |
| not run | nothing was learnt | find out why and run that part again; it never counts as working |

Then the whole ticket with nobody watching, the only proof that turns `handsOff` on. It uses Claude usage:

```
node planning/tools/prove-hands-off.mjs 11.19.0
```

> **To be checked:** this command is being built under SPB-278. Check its name, options and what a pass looks like when it lands,
> then delete this note. Without a passing run, `handsOff` stays `false`.

`moduleUpdate` isn't covered by either: it stays `false` until `marketplace-update` has been proven on that version by itself
(as SPB-191 did on 11.17.0), on a copy.

**Done when** `prove-version` ends with 0 fail and 0 not run, or each one left is explained in the ticket, and the hands-off run has passed or its failure is written down.

## 5. Fix what failed

For each fail, in this order:

1. Run that part again alone. A timing failure on a busy machine goes away; a real one doesn't. One that comes and goes is still a finding.
2. Fix it in the suite with a test, using the live answer as the fixture. **Never compare a version number in the code:** ask
   the table (`fact(version, "...")`). If no fact covers the difference, add one to every row. A test fails on a version compared anywhere else.
3. If it can't be fixed, write it in `plugins/mendix-agentic/skills/studio-pro-authoring/reference/tested-limits.md`, with what to do instead.
4. Work that isn't about this version gets its own ticket.

Commit, then run the parts that failed again (`--parts`), and the same parts on the nearest version already in the table, to show the fix
broke nothing there. The full run on the final code comes in step 6.

**Done when** each fail is fixed, a written limit, or a ticket.

## 6. Put in the row

1. Add the row to `VERSIONS` in `plugins/mendix-agentic/lib/studio-pro-versions.mjs`, from the run's suggested row, in version order.
   Keep `null` for what no run answered: unknown is careful, a guess isn't. Never copy a neighbour's row. `evidence` names the ticket and what was proven.
2. Run the tests. These hold the list of proven versions on purpose, so update them by hand, from the evidence:
   `studio-pro-versions.test.mjs` (what the version answers, and the lists of versions with and without a row), `side-by-side.test.mjs`,
   `access-rules.test.mjs` and `hands-off-1117.test.mjs` when the version joins theirs.
3. Update what people read: the supported versions in `plugins/mendix-agentic/README.md`, `tested-limits.md`, and `planning/research-notes.md`
   (then `node planning/tools/build-research-notes.mjs`). Search the suite's `.md` files for the previous newest version
   (`git grep -n "11\.18\.0" -- plugins ':!*CHANGELOG.md'`) and add the new one where the sentence is true of it.
4. Commit, then run it all once more on the code that will be released:

```
node planning/tools/prove-version.mjs 11.19.0
node planning/tools/new-releases.mjs
```

**Done when** the first ends with nothing unexplained and no line starting `DIFFERS`, and the second says `in the table` beside the version.

## 7. Release

1. A fresh reviewer with none of this session's context reviews the diff; settle what it finds.
2. Release the suite as *Releasing* in `plugins/mendix-agentic/README.md` says: lock, version, changelog, all three sets of tests,
   commit, tag, `main`, `release`, tag, unlock. The changelog says the version is now supported, its limits, and any Mendix known issue
   that should stop a project from upgrading.
3. Check it is out: `git ls-remote origin refs/heads/release` names the tag's commit.
4. Put the evidence in the ticket and close it with the `finish` skill.

Projects take the release themselves, and moving a project to the new Studio Pro is that project's own decision, not part of this.

**Done when** `release` carries the row, the ticket is done, the test app is closed and clean, and the installer is deleted.
