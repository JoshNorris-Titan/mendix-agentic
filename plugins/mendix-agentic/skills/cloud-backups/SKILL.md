---
name: cloud-backups
description: Handle the backups of a mendix-agentic app on Mendix Cloud with Josh's saved token - list them, make one, download one to a folder outside every repository, restore one (also from another environment of the same app), delete one, or empty an environment. A restore goes when Josh asks for it, an emptying and a delete wait for his plain yes, and a restore or emptying first makes a fresh backup as the way back. Use when Josh says "back up Acceptance", "make a backup", "what backups are there", "download last night's backup", "restore yesterday's backup", "put Production's data in Development", "undo the restore", "delete that backup", or "empty Development". Not for putting a previous build back (cloud-deploy), and not for a local database.
---

# Backups

Everything goes through `portal-access`: read its *Rules for every change* first; they hold here. `<portal>` is
`node "${CLAUDE_PLUGIN_ROOT}/skills/portal-access/scripts/portal.mjs"`, run from the workspace.

Only when Josh asked for it in this session. A hands-off run or a subagent can only look at the list. Each change is planned (`plan`), told to
Josh, then run with its `run` command, on its own and **in the background**: Mendix takes minutes, a big restore longer.

## What is there

`<portal> read backups --env <Environment>`: 100 at a time, `--offset 100` for the next. Give Josh the few that matter, not the list: when it was made (his local time), the build, by hand
or automatic (its comment), and when Mendix deletes it. Mendix keeps nightly ones two weeks, Sunday's three months, a month's first Sunday's a year, and one made by hand three months.
Take the number (`snapshot_id`) from here; never guess which one he means when two fit.

## Make one

```
<portal> plan backup-make --env <Environment> [--comment "<why>"]
```

The app keeps running. The comment is seen by everyone in the Portal: say what it is for, neutrally, and don't name the tooling. On Production it needs his own words (`portal-access`, rule 4).

## Download one

```
<portal> plan backup-download --env <Environment> [--backup <number>] [--content database]
```

Without a number: the newest finished one. It lands in `Mendix backups\<app>` in Josh's Windows user folder and stays until he deletes it. Tell him where it is, how big it is,
and any it names as older than 30 days. Never copy or move it into a repository or a served folder, and don't open it to look at people's data
unless he asks. Production needs his own words each time, because it is real people's data.

## Restore one

```
<portal> plan backup-restore --env <the one that is overwritten> --backup <number> [--from <Environment the backup is of>] [--content database]
```

1. Be sure which way round it goes: `--env` loses its data. Say it to Josh in one sentence before you run it.
2. **Production's data into another environment:** first read the project's own rules (`docs/environments.md`, its `CLAUDE.md`). If they forbid real
   data there, say so and stop; they win. Otherwise say plainly that real people's data goes there. The app then stays stopped: its scheduled jobs could email real people. A backup of an environment that got
   Production's data earlier holds it too; Claude can't see that from the list, so ask when it may be so.
3. It goes because he asked for it (`portal-access`, rule 4). That covers the fresh backup, the stop, the restore and the start.
4. **Left stopped:** ask him whether to start it, and say what would run. When he wants it, `app-start` (`cloud-environment`) starts it, with his answer as the words.

A backup goes only into the same app. Uploading a file, or another app's backup, is Josh's to do in the Portal. A free app can't be restored from here.

## Empty one

`<portal> plan empty --env <Environment>`: every record, file and user account goes. It is shown to him and waits for his yes (`portal-access`, rule 5). Only when he asked for exactly that; for "reset the test data", ask what he means first.

## Delete one

`<portal> plan backup-delete --env <Environment> --backup <number>`: one at a time, by number, and it can't be brought back, so it waits for his yes (`portal-access`, rule 5). Never delete one to make room or to tidy up unless he named it.

## When it doesn't work

It says whether the data was touched, whether the app is up, and the way back. Tell Josh in that order.

- **"wasn't touched":** nothing is lost. Say whether the app is running.
- **"half replaced", "isn't known":** the app is stopped. Don't start it, and don't send anything again. Look first: `<portal> read restore --env <Environment> --restore <number>` with the number it printed (also in `<portal> last`).
- **The way back** is the fresh backup it names. Going back is a restore like any other: only when he asks for it.
- **Cut off:** `<portal> last` shows how far it got and the fresh backup's number, `<portal> read environments` how things are. Never repeat a step from memory.

## Checks

Report as **passed**, **failed** or **not run**: the backup finished; the file is there with its size; the restore finished and the app is as it should be (running, or stopped on purpose); the deleted backup is gone from the list.
