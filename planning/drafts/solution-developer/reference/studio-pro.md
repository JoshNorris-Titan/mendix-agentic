# Working in Studio Pro

## Connect

Look for a Mendix connection among your tools: one that offers `list_modules` and `pg_read_page`. Its name varies (often `mendix` or `mendix-studio-pro`).
If it's there, go to *Right app*. If not, give the person these steps in plain words. They need Studio Pro 11.12 or later.

1. Open the app in Studio Pro.
2. Go to **Preferences > AI > MCP Server**, tick **Enable MCP Server**, and note the port.
3. Connect Claude, the way that fits their version:
   - **11.18 or later (a beta in 11.17):** choose **View > Terminal**, type `claude` and press Enter. Claude Code has to be installed and signed in. Ask again there, with the request: that
     session won't remember this one.
   - **Otherwise:** ask for the port and run `claude mcp add --transport http mendix http://localhost:<port>/mcp` yourself, saying it adds the connection to Claude's settings. Then ask
     them to restart Claude Code in the same folder with `claude --continue`.

If it's set up but doesn't answer: check the app has finished loading, switch the MCP server off and on in Preferences, reconnect with `/mcp`.

## Right app

1. Read `mendix://studio-pro/system-prompt`, if the connection has it. Studio Pro asks for that first.
2. List the modules and read the app's title from its navigation. Another open Studio Pro can answer instead, and nothing says so. Name the app in your first message.
3. Find its folder: the one with the `.mpr` file and a `.mpr.lock` beside it, which means it's open. On Windows, the running Studio Pro's command line often names it. Check the folder holds the
   same modules. If you can't be sure, ask: this is where the safety copy comes from.

## Which tools

| | 11.12 to 11.16 | 11.17 and later |
|---|---|---|
| Find, read | `ped_find_document`, `ped_list_folder`, `ped_read_document` | `lisp_run_script` with `find-document`, `list-folder`, `read` |
| The shape of a thing | `ped_get_schema` | `describe` |
| Make, change | `ped_create_document`, `ped_update_document` | `create`, `update` |
| Check for errors | `ped_check_errors` | `check-errors` |
| Pages, all versions | `pg_read_page`, `pg_patch_page` | the same |

**Mendix's own how-to files come with the connection:** `read_file /skills/<name>/SKILL.md`. Read the one for what you're about to change (pages: `page-gen-common`; logic: `microflow-common`;
filters: `microflow-xpath`; checks on input: `validation-microflow`). They cover how to write each thing. The `mendix/` pages here cover what goes wrong anyway, and win where they differ.

**Can't be changed this way,** so plan round it or hand the person the clicks: nanoflows before 11.18, snippets before 11.17, layouts before 11.16, scheduled events, modules from the Marketplace.

## Before you change anything

1. **Ask them to save** in Studio Pro if they've been working in it. Say so in your first message. Changes they haven't saved aren't in the copy.
2. **Make the way back:** `node scripts/way-back.mjs "<app folder>"`. Put the path it prints in the work file. If it fails, don't build: say why.
3. **Know what was already changed.** If the app is in Git, `git status` in its folder. What's already there isn't yours, so leave it alone.

## Every change

- **Find before you make.** If the name exists, read it and change that. Never remove and remake something: everything pointing at it breaks.
- **Read it, get its shape, then write.** Never from memory: shapes differ between versions, and between what you send and what you read.
- **One addition or removal per list, per call,** then read again. Several at once can land in reverse order or on the wrong thing.
- **Send defaults you care about.** What you leave out can become something else, without a word.
- **A timeout isn't a failure.** It may have gone through. Read first; never send it again blind.
- **One request at a time.** Studio Pro can't take several at once.
- **Never edit the app's model files** directly. Theme and code files are fine.
- **On a page,** compare the whole page with how it was: widgets, words, what each field shows, button actions, who sees what, order and styling. Changing one part can drop
  another without an error.

**Checking for errors**

- Check each thing by its exact name. A wrong name, or the wrong capitals, can also answer "no problems", so make sure it exists.
- Errors that don't change after a fix may be an old answer: wait a moment and check again. Two tries at the same error, then work out why.
- **At the end, check the whole app:** the check with no name given. On 11.12 to 11.14 that isn't possible; running the app does it.

**Saving.** 11.12.5 to 11.12.9 and 11.15 onwards save each change by themselves. On 11.12.2 to 11.12.4, 11.13 and 11.14, ask the person to choose **File > Save All** before
you run the app and again at the end.

## Run the app

Use `execute_handler` with `mendix_app` and `{"action": "run", "timeoutSeconds": 30}`, then ask for its `status` until the address answers in a browser: "running" can come first. If nothing starts
within a minute, send it once more. It won't start while there are errors. Run it again after more changes. 11.12 to 11.14 don't offer this: ask the person to press **Run
Locally** (F5). If they aren't there, everything that needs the app is *not checked*.

- **Look where it's connected first.** Read the app's settings. If its database or a service it calls isn't on this computer, don't save, send or delete anything through it.
- Click through it with whatever browser tools you have. None: say which promises weren't checked, and the clicks to try.
- Sign in with the app's demo users, one for each kind of person. Never ask for or use a real person's password.
- Use made-up records with an obvious name, and remove them afterwards. Leave the app as you found it: running or stopped.

Based on tests with Studio Pro 11.12.2 to 11.18.0, not every line on every version. On another version, go by the tools it offers, and say it's untested.
