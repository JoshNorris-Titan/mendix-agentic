# Reading the app in Studio Pro

## Connect

Look for a Mendix connection among your tools: one that offers `list_modules` and `pg_read_page`. Its name varies
(often `mendix` or `mendix-studio-pro`). If it's there, go to *Before the first read*.

If not, stop and give the person these steps, in plain words:

1. Open the app in Studio Pro.
2. Go to **Preferences > AI > MCP Server**, tick **Enable MCP Server**, and note the port shown there.
3. Connect Claude, one of two ways:
   - **Studio Pro 11.18 or later (easiest; a beta in 11.17):** choose **View > Terminal** and start Claude Code there.
     Studio Pro connects it by itself. It also adds a few settings files to the app's folder.
   - **Any other version:** close Claude Code, run this in the folder you use it from, with your own port, and start it again:
     `claude mcp add --transport http mendix http://localhost:<port>/mcp`
     Use `localhost`, not `127.0.0.1`, which Studio Pro refuses.

If it's set up but doesn't answer: check Studio Pro is open and has finished loading, switch the MCP server off and on
again in Preferences, then reconnect with `/mcp`. A first call can fail while the app loads, so try once more.

## Before the first read

1. Read the connection's resource `mendix://studio-pro/system-prompt`, if it has one. Studio Pro asks for that first.
2. **Check it's the right app.** Another open Studio Pro can answer instead, and nothing in the answer says so. List the
   modules, read the app's title from its navigation, and tell the person which app you're reading. If what they asked about isn't
   in it, stop and ask.

## What to read with

Use only these. Everything else on the connection can change the app or run it.

- **Both kinds:** `list_modules`, `pg_read_page`, `read_file`, `glob`.
- **Studio Pro 11.12 to 11.16:** `ped_find_document`, `ped_list_folder`, `ped_read_document`, `ped_get_schema`.
- **Studio Pro 11.17 and later:** `lisp_run_script`, which **can also change the app**. Send only `find-document`,
  `list-folder`, `read`, `describe` and `check-errors`. Any other command counts as a change.

| To find out | Read |
|---|---|
| What's on a screen, its wording, and who can open it | the page |
| How people reach it, and each role's home page | the navigation (one for the whole app: give no name) |
| What information there is, and who may see or change it | the module's domain model, with its access rules |
| Allowed values | the enumeration |
| What a button does, its checks and messages | the microflow it calls |

## What can't be read

Say so in the description when it matters; never fill the gap with a guess.

| | Readable |
|---|---|
| Nanoflows (logic that runs in the browser) | from 11.18 |
| Snippets (parts shared between pages) | from 11.17 |
| Layouts (the frame around a page) | from 11.16 |
| The app's user roles and overall security | not on 11.12.6. A page still lists its module's own roles |
| Scheduled events | don't count on it |
| Real data, and how a screen looks | never |

Checked on Studio Pro 11.12.2 to 11.18.0. On another version, go by the tools the connection offers, and say it's untested.
