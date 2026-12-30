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
3. Find its folder: the one with the `.mpr` file and a `.mpr.lock` beside it, which means it's open. On Windows, the running Studio Pro's command line often names it, and the program's own path gives
   the version. Check the folder holds the same modules. If you can't be sure of the folder or the version, ask.

**What the version means for the person.** Say theirs in your first message:

| Version | Saving | Running the app |
|---|---|---|
| 11.15 and later | by itself | You can: "I'll run the app on this computer to try the change, unless you'd rather I didn't." |
| 11.12.5 to 11.12.9 | by itself | Only they can: "When it's built I'll need you to press Run Locally (F5) so I can try it. If you're away, I'll finish and list what I couldn't try." |
| 11.12.2 to 11.12.4, 11.13, 11.14 | they choose **File > Save All** | The same, with Save All first |

If they said no to the first two questions and it's one of the lower two rows, don't wait for them. Finish everything else, mark what needs the app as not checked, and put the clicks at the top of the report.

## Which tools

| | 11.12 to 11.16 | 11.17 and later |
|---|---|---|
| Find, read | `ped_find_document`, `ped_list_folder`, `ped_read_document` | `lisp_run_script` with `find-document`, `list-folder`, `read` |
| The shape of a thing | `ped_get_schema` | `describe` |
| Make, change | `ped_create_document`, `ped_update_document` | `create`, `update` |
| Check for errors | `ped_check_errors` | `check-errors` |
| Pages | `pg_read_page`; new pages and new parts: `pg_patch_page`; **a small change: `ped_update_document`** | `pg_read_page`, `pg_patch_page` |

**Mendix's own how-to files come with the connection:** the `read_skill` tool on 11.12, `read_file /skills/<name>/SKILL.md` from 11.15. Read the one for what you're about to change (pages:
`page-gen-common`; logic: `microflow-common`, or `microflow-common-auto-layout` on 11.17 and later; filters: `microflow-xpath`; checks on input: `validation-microflow`). They cover how to write each thing. The `mendix/` pages here cover what goes wrong anyway, and win where they differ.

**Can't be done this way,** so plan round it or give the person the clicks:

- every version: scheduled events, modules from the Marketplace
- before 11.18: nanoflows. Before 11.17: snippets, deleting a document. Before 11.16: layouts, new Java actions.
- 11.12.6, and don't count on it on 11.12 to 11.14: a module's or the app's roles, overall security, app settings. You can't read them either.
- 11.17 and later: taking a role off a rule or a user
- 11.12.2, 11.12.3 and 11.13: changing a field's rights or a rule's default, or removing a rule. Set the old rule's condition to `[false()]` and add a corrected copy.

## Before you change anything

1. **Make the way back:** `node "<this skill's folder>/scripts/way-back.mjs" "<app folder>"`. It never touches the app, and writes its own steps for going back. Put the path in the work file. If Node isn't
   installed, copy the app's folder yourself, outside it, without `deployment` (but with `deployment/data`), `.mendix-cache` and `.git`. If you can't make a copy, don't build: say why.
2. **Know what was already changed.** If the app is in Git, `git status` in its folder. What's already there isn't yours, so leave it alone.
3. **Check the whole app for errors now,** where the version can, and note them. Old errors aren't yours to fix. They do stop the app running, so report that.

## Every change

- **Find before you make.** If the name exists, read it and change that. Never remove and remake something: everything pointing at it breaks.
- **Read it, get its shape, then write.** Never from memory: shapes differ between versions, and between what you send and what you read.
- **One addition or removal per list, per call,** then read again. Several at once can land in reverse order or on the wrong thing.
- **Send defaults you care about.** What you leave out can become something else, without a word.
- **A timeout isn't a failure.** It may have gone through. Read first; never send it again blind.
- **One change at a time.** Never send two together.
- **Never edit the app's model files** directly. Theme and code files are fine.
- **On a page,** compare the whole page with how it was: widgets, words, what each field shows, button actions, who sees what, order and styling. Changing one part can drop
  another without an error.

**Checking for errors**

- Check each thing by its exact name. A wrong name, or the wrong capitals, can also answer "no problems", so make sure it exists.
- Errors that don't change after a fix may be an old answer: wait a moment and check again. Two tries at the same error, then work out why.
- **The whole app:** the check with no name given. On 11.12 to 11.14 there isn't one; running the app does it.

## Run the app

**Starting it is already a change.** It updates the database to match the app, and runs whatever is set to run at startup. So before the first run, read the app's settings, its startup logic and its
scheduled events, if you can. **Don't start it** if the database isn't on this computer, or if starting would send anything to real people or another system. If you can't tell, ask when they're
there; otherwise leave it, and list what wasn't checked.

Use `execute_handler` with `mendix_app` and `{"action": "run", "timeoutSeconds": 30}`, then ask for its `status` until the address answers in a browser: "running" can come first. If nothing starts
within a minute, send it once more. Run it again after more changes.

- Click through it with whatever browser tools you have. Studio Pro may have its own: look for `playwright` in `query_handlers`. None: say which promises weren't checked, and the clicks to try.
- Even on this computer, a service it calls can be a real one. Don't save, send or delete anything that would reach it.
- Sign in with the test sign-ins they gave you, one for each kind of person. Didn't get any? Don't go looking for passwords in the app or its files: what needs them is not checked. Never use a real person's
  password, and never write a password in the work file, the report or a brief.
- Use made-up records with an obvious name, and remove them afterwards. Leave the app as you found it: running or stopped.

Based on tests with Studio Pro 11.12.2 to 11.18.0, not every line on every version. On another version, go by the tools it offers, and say it's untested.
