---
name: cloud-environment
description: Change how a mendix-agentic app's environment on Mendix Cloud is set up, with Josh's saved token - constants, scheduled events and custom runtime settings (old and new value shown, secrets hidden, everything else left as it was), start, stop or restart the app, scale it, set or remove tags, and list, make, change or delete webhooks. Production and webhooks change only on Josh's own request, and the project's environment register is brought in line afterwards. Use when Josh says "set that constant on Acceptance", "turn on the scheduled event", "change the API key in Development", "restart Acceptance", "stop the app", "start it again", "give Production two instances", "tag the environment", or "add a webhook". Not for environment variables (only in the Portal), a constant's default in the model, deploying (cloud-deploy) or an app on this machine.
---

# Environments

Everything goes through `portal-access`: read its *Rules for every change* first; they hold here. `<portal>` is
`node "${CLAUDE_PLUGIN_ROOT}/skills/portal-access/scripts/portal.mjs"`, run from the workspace.

Only when Josh asked for it in this session. A hands-off run or a subagent can only look. Each change is planned (`plan`), told to Josh, then run with
its `run` command, on its own; a restart, a start, a stop and a scaling **in the background**, since they take minutes. A free app has none of this.

## Settings

```
<portal> plan settings-change --env <Environment> --constant <Module.Name> --value "<value>"
<portal> plan settings-change --env <Environment> --event <Module.Name> --value on|off
<portal> plan settings-change --env <Environment> --setting <name> --value "<value>" | --remove yes
<portal> plan settings-change --env <Environment> --changes "<file.json>"
```

- **What is there:** `<portal> read settings --env <Environment>` gives the names, with every value hidden; the plan shows the old and new value of what changes.
- **Several at once** go in one file, so they are one change:
  `[{"constant": "Core.Limit", "value": "7"}, {"constant": "Core.Key", "valueFrom": "C:/Users/.../key.txt"}, {"event": "Core.SE_Mail", "value": "on"}, {"setting": "X", "remove": true}]`
- **Save such a file as UTF-8** (Notepad: Save as, Encoding, UTF-8); another kind is refused.
- **A secret never goes in the chat, a command or that file.** Josh saves it in a text file with nothing else in it, outside every repository; give its path with `--value-from`
  (or `valueFrom`). Don't open the file. Anything Josh calls a secret goes this way, also when the name doesn't show it.
  An address with more than a host in it (a path or a query) counts as one; true/false never does, nor a date in a DateTime
  constant. A number does only when its name says so (`Core.DoorPin`, `Core.adminpwd`; not `Core.TokenMinutes`). A lower-case name that ends in `pin` is known only in clear cases such as `doorpin`: treat any other one as a secret yourself.
  What the register calls a secret always is one. Afterwards tell him the file is still there and that he can delete it.
- **Restart:** a change takes effect at the next restart. Say so, and ask whether to restart; never do it by yourself.
- Removing a setting or making one blank can't be undone, so it is shown to him and waits for his yes (`portal-access`, rule 5), on every environment.
- **Can't be read back:** Mendix shows some secrets only as stars. Then the script says so for that one; the only proof is that the app works with it. It isn't a failed change.
- **Without a value:** the plan names constants Mendix has no value for. They go back exactly as they came.
- **Environment variables** can't be set with a token. Josh sets them in the Portal (Environments, Details, Runtime).

`OTHER SETTINGS ARE DIFFERENT NOW` means exactly that: tell Josh which, first, and don't restart.

### The environment register

`docs/environment-register.md` says what each environment should have (`release-runbook`, *Standing rules*). After a settings change the script names each line that no longer
matches and what it should say. Edit exactly those cells, nothing else, in the same piece of work: a secret is `set`, never its value. Then check it:

```
node "${CLAUDE_PLUGIN_ROOT}/skills/release-runbook/scripts/cloud-read.mjs" check-register <Environment>
```

"Pending restart" there is right until the restart. If the register was right and Josh's request goes against it, say so before the change. A project without a register gets none from this.

## Start, stop, restart

`<portal> plan app-start --env <Environment>`, `app-stop`, `app-restart`. Tell Josh what else a start brings: waiting settings, and a build that was copied but isn't running yet.

An environment that was given Production's data (`cloud-backups`) needs his own words (`portal-access`, rule 4) for anything that can start its scheduled jobs: a start, a restart, a scaling, turning an event on, and a deploy (`cloud-deploy`). They could reach real people. Suggest turning those events off first.
A restore made in the Portal, or from another workspace or computer, isn't seen. If Josh, a ticket or the environment register says its data came from Production, ask him before any of these, whatever the plan says.

When it doesn't start, tell him it is down, then why, with the log lines it printed. Don't try again by yourself.

## Scale

`<portal> plan scale --env <Environment> --instances <n> --memory <MB per instance>`. Mendix restarts the app for it. Only a running app is scaled. When the plan says the present size isn't shown, ask Josh to
look it up in the Portal first. `NOT CONFIRMED` can mean only that a token can't see the size: it says what Mendix answered, and Josh checks it in the Portal.

## Tags

`<portal> read tags --env <Environment>`, then `<portal> plan tag-set --env <Environment> --tag "<tag>"` or `tag-remove`. Everyone in the Portal sees a tag: keep it neutral and don't name the tooling.
Mendix's docs say a changed tag takes effect only after a restart: say so, and ask before restarting.

## Webhooks

```
<portal> read webhooks
<portal> plan webhook-make --name "<Name>" --url https://<host> | --url-from "<file>" --events teamserver.push,package.uploaded
<portal> plan webhook-change --webhook <name or id> [--name ..] [--url ..|--url-from ..] [--events ..] [--active yes|no] [--secret-from "<file>"] [--headers-from "<file>"]
<portal> plan webhook-delete --webhook <name or id>
```

- A webhook belongs to the whole app, so each of these needs his own words (`portal-access`, rule 4), and deleting one waits for his yes (rule 5). It sends commit messages, names and email addresses to that address: say where they go.
- An address with more than a host in it can be a secret, so it comes from a file; so do the validation secret and the headers (`{"Header-Name": "value"}`).
- Its name takes letters, digits, spaces and `_`; everyone in the Portal sees it, so keep it neutral.
- `--events` replaces the whole list, `--headers-from` all headers. When its `Authorization` header isn't shown
  afterwards, it is `NOT CONFIRMED`: the header may be missing. The Portal's page hides it, so Josh checks where the messages arrive, and sets it again in the Portal if they are refused. To pause one, `--active no`; a deleted one can't be brought back.

## When it doesn't work

`NOT CONFIRMED` is reported as that. Nothing is sent twice: look (`read settings`, `read environment --env <Environment>`, `read tags`, `read webhooks`) before anything is planned again. **Cut off:** `<portal> last`.

## Checks

Report as **passed**, **failed** or **not run**: the change was read back; every other setting (or tag) is as it was; the app is running or stopped as asked; the register matches.
