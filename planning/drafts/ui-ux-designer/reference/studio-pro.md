# Reading the app in Studio Pro

## Connect

Look for a Mendix connection among your tools: one that offers `list_modules` and `pg_read_page`. Its name varies
(often `mendix` or `mendix-studio-pro`). If it's there, go to *Before the first read*.

If not, stop and give the person these steps, in plain words. They need Studio Pro 11.10 or later; an older version has no
connection to turn on, so this skill can't read that app: say so.

1. Open the app in Studio Pro.
2. Go to **Preferences > AI > MCP Server**, tick **Enable MCP Server**, and note the port shown there.
3. Connect Claude. Give them only the way that fits their version:
   - **Studio Pro 11.18 or later (easiest; a beta in 11.17):** choose **View > Terminal**, type `claude` and press Enter.
     Studio Pro connects it by itself. Claude Code has to be installed and signed in already. This may add a few settings
     files to the app's folder. Ask for the design again there, with your request: that session won't remember them.
   - **11.10 to 11.17, or to use their own terminal:** ask for the port and run this yourself, saying it adds the connection to Claude's settings:
     `claude mcp add --transport http mendix http://localhost:<port>/mcp` (keep `localhost` exactly as shown). Then ask them to close
     Claude Code and start it again in the same folder with `claude --continue`, which keeps this conversation.

If it's set up but doesn't answer: check Studio Pro is open and has finished loading, switch the MCP server off and on
again in Preferences, then reconnect with `/mcp`. A first call can fail while the app loads, so try once more.

## Before the first read

1. Read the connection's resource `mendix://studio-pro/system-prompt`, if it has one. Studio Pro asks for that first.
2. **Check it's the right app.** Another open Studio Pro can answer instead, and nothing in the answer says so. List the
   modules, read the app's title from its navigation, and tell the person which app you're reading. If they name a screen or area
   that should already exist and it isn't there, stop and ask. Something new won't be there, and that's fine.

## What to read with

Use only these. Much of the rest can change the app or run it.

- **Both kinds:** `list_modules`, `pg_read_page`, `read_file`, `glob`.
- **Studio Pro 11.12 to 11.16:** `ped_find_document`, `ped_list_folder`, `ped_read_document`, `ped_get_schema`.
- **Studio Pro 11.17 and later:** `lisp_run_script`, which **can also change the app**. Send only `find-document`,
  `list-folder`, `read` and `describe`. Any other command counts as a change.

| To find out | Read |
|---|---|
| What's on a screen, its wording, and who can open it | the page |
| How people reach it, and each role's home page | the navigation (one for the whole app: give no name, or `nil` in a script) |
| What information there is, and who may see or change it | the module's domain model, with its access rules |
| Allowed values | the enumeration |
| What a button does, its checks and messages | the microflow it calls |

## What can't be read

Say so when it matters; never fill the gap with a guess.

| | Readable |
|---|---|
| Nanoflows (logic that runs in the browser) | from 11.18 |
| Snippets (parts shared between pages) | from 11.17; before that, in the last build's page files |
| Layouts (the frame around a page) | from 11.16; before that, in the last build's layout files |
| The app's user roles and overall security | from 11.15; not on 11.12.6, untested in between. A page still lists its module's own roles: describe them in plain words and list that as an assumption |
| Scheduled events | don't count on it |
| Real data, and how a screen looks | never |

Based on tests with Studio Pro 11.12.2 to 11.18.0, not every line on every version. On another version, go by the tools the connection offers, and say it's untested.
