# Tested limits of the Studio Pro connection

Read this when a fact elsewhere is tagged with a Studio Pro version, after a Studio Pro
upgrade, or when the connection behaves differently from what a chapter says. Each row says
what was tested, on which version, how, and the result. Re-run after every upgrade:
`scripts/probe-readonly.mjs` for the read-only rows; the write rows need Josh's approval
because they create documents in a throwaway module.

## Every supported version, by its own run (SPB-257 to SPB-260, 2026-12-24)

Each version's test app, opened by `planning/tools/prove-version.mjs`; results in `planning/reviews/version-runs/` (11.16.0:
`planning/reviews/spb-259-evidence/`). The suite's answers are in `lib/studio-pro-versions.mjs`. "?" is not tried, and the suite takes the careful route.

| Studio Pro | A write saves itself | Access rules | Retrieve range | A new flow's return type, positions | Error check | Side by side | Commit with no window |
|---|---|---|---|---|---|---|---|
| 11.12.2, 11.12.3 | no | retire | no | object, `relativeMiddlePoint` | `documents` | yes | no |
| 11.12.4 | no | in place | yes | the same | `documents` | yes | no |
| 11.12.5 to 11.12.9 | **yes** | in place | yes | the same | `documents` | yes | no |
| 11.13.0 | **no** | **retire** | **no** | string, `x` and `y` | `documents` | yes | no |
| 11.14.0 | **no** | in place | yes | the same | `documents` | yes | no |
| 11.15.0, 11.16.0, 11.16.1 | yes | in place | yes | the same | `filters` | yes | yes |
| 11.17.0, 11.17.1, 11.18.0 | yes | script, all but taking a role off | yes | script | script | yes | yes |

- **Where 11.12 changed:** 11.12.4 changes and removes access rules in place and sets a retrieve's range; from 11.12.5 a write
  is on disk by itself. 11.12.3 answers as 11.12.2 in all of these.
- **A newer version isn't always ahead** (11.13.0 came out the day after 11.12.2, 11.14.0 before 11.12.4): 11.13.0 is back to 11.12.2's limits in saving, access rules and ranges, and
  11.14.0 in saving: 25 s after a change it wasn't on disk. So save after each change there, as the after-write note says.
- **How soon a write is on disk** where it saves itself: 1 to 2 s in most runs, 6 s once on 11.17.1, and on 11.16.0 2 s in one
  run and 12 s in another (`spb-259-evidence/11.16.0.md`). The suite's scripts that read the disk
  wait until the `.mpr` and its unit files have been still for 8 s (`lib/mpr-settle.mjs`), and for a write the session sent that isn't on disk
  yet, until it is or it returned 20 s ago; one that hasn't returned is given the connection's 30 s first. They stop after 60 s in all
  (30 s in the Marketplace scripts) and say so (SPB-309).
- **Commit with no window** (`vc_commit`, `vc_push`) works on all six from 11.15.0 to 11.18.0, and the suite uses it there: 11.17.0 (SPB-069, SPB-153),
  11.17.1 (SPB-261), 11.18.0 (SPB-258), 11.15.0, 11.16.0 and 11.16.1 (SPB-300, 2026-12-27). With no sign-in saved for that Studio Pro and
  Windows user, up to 4 Sign In boxes hold it (SPB-074; kept per version, SPB-203); unanswered, a call runs past the connection's 30 s, which is what
  the two tries of SPB-069 on 11.15.0 did.
- **It commits over errors without asking**, where the Commit window asks "The project contains errors. Do you still want to commit?": seen on each of
  the six with an undefined variable in a microflow, and with a private constant without a value (CE7159, which `mx check` doesn't count) (SPB-300,
  `spb-300-evidence/`). An answer that comes late can still be a commit (11.18.0: just past 30 s). So the suite checks the whole app itself before each such commit (`lib/commit-check.mjs`): errors refuse; when it can't tell, `vc.mjs`
  takes the Commit window and Claude's own call is denied.
- **It can wait behind the question about unsaved changes** (11.15.0, 11.16.1 and 11.17.0, a microflow changed through the model service; not on every try; SPB-301): no answer
  in 30 s, and no commit. The suite answers it Cancel and says how to save; after that the commit went through (SPB-305).
- **A push the server turns down** (11.15.0, 11.17.0, 11.17.1) gets no answer in 30 s either: Studio Pro shows "Your changes could not be sent to the remote
  repository". The suite closes that box and says the commit is here only (SPB-305). Once the server took it, the same push went through.
  On a remote in a local folder a server hook doesn't stop Studio Pro's push (11.17.0, 8 of 8, SPB-327): git's own push is refused, then Studio Pro's
  git library writes the commit there without running the hook. The suite asks the remote, so "pushed" is true. A server over the network wasn't tried.
- **Two Studio Pros can swap a port**, and the connection doesn't say whose app it is: a commit over it would be the other app's. So a script of
  the suite's proves before each that the process on the port is the one in the app's `.mpr.lock` (`lib/connection-owner.mjs`, SPB-300), and so does the guard before
  Claude's own `vc_commit` or `vc_push`.
- **How long it takes on a real app** (a copy of Ameristar Orion X on 11.15.0, 2026-12-27, Sign In boxes declined meanwhile): 8 commits after the first took 10.7 to
  20.2 s, their pushes 4.3 to 19.2 s, 1 or 20 microflows changed alike. The very first commit from the new clone took just over 30 s (the line-ending reset,
  below): it landed, and its push had to be sent again. Through the suite's own hooks, 6 more took 10.9 to 23.3 s and their pushes 4.3
  to 10.5 s; the check for errors before each took the guard 3.7 to 43.5 s, which Studio Pro's 30 s doesn't include.
- **Side by side** was shown in two ways. 11.12.6, 11.15.0 and 11.17.0 (SPB-093, SPB-049): either app closed, and the port setting changed
  under a running Studio Pro. On all 16 (2026-12-25): the suite's own launcher opened a second test app, and refused a third that names the first's port, with both
  still answering as themselves; then either was closed with the other still answering (`version-runs/<version>.md`, or its `-screen.md`).
  The second Studio Pro has shown its Crash Report box on 11.17.1 (one try in three) and 11.18.0, with no crash in 11.17.1's log. It answers over its connection
  all the same, but can't be closed from outside until the box is closed. The suite's open and close scripts close that box unsent, by its window (SPB-306), and say so; a save
  names one and leaves it, since someone may be filling it in. If it stays, close it with the X in its corner. Send Report isn't needed.
- **A commit that has to combine, on 11.18.0,** stopped short once on 2026-12-25 (SPB-312): Studio Pro made the commit and never began the rebase. Its log has, 3 s after
  the commit, "Unable to perform either hidden or inactive command": a command it runs by itself found itself switched off for a moment, and it didn't try again. (The log doesn't
  name the command. No fetch and no rebase followed, as they do within 5 s of every other such commit, so it was most likely the update that comes before the rebase.) When nothing has begun 20 s after
  the commit, `vc.mjs` now asks for Studio Pro's own Pull, with the same choice of rebase or merge, and Studio Pro pushes the result. Right before each press it looks again that the branch, the commits and the files are as the commit left them; where that can't be done or they aren't it says NOT-COMBINED: the commit is here, `vc.mjs pull`, then `vc.mjs push`.
- **Hands-off runs** passed on all 16 (2026-12-25, `version-runs/<version>-hands-off.md`): one small ticket, a flow and its unit test, from the
  plan to a pushed branch in 10 to 13 minutes. Studio Pro rewrote 50 generated files as the app started, and none got into a commit
  (SPB-299). The commit goes through git there. Not shown: a bigger ticket, a screen change, an app with its whole model in one file.
- **Failed first, passed on a rerun:** turning a microflow into a nanoflow on 11.16.0 (`spb-259-evidence/nanoflows-with-spb-292.md`),
  and the clean check after making a layout on 11.16.1 (`spb-259-evidence/11.16.1-design.md`).
- **Retiring a rule** as a whole (`[false()]` plus the corrected copy) was tried on 11.12.2 only; on 11.12.3 and 11.13.0 each change it is made of was.
- **Screen steps** (running the app and its tests, commit, pull, push, two people's changes, a flow to a nanoflow and back,
  two apps open) pass on 11.12.3, 11.12.4, 11.12.5, 11.12.7, 11.12.8, 11.12.9, 11.13.0, 11.14.0, 11.16.1 and 11.17.1.
- **Not tried on any version added here:** the Marketplace update.
- **A busy port on 11.13 and later** (Studio Pro then picks another one itself, says Mendix's 11.13.0 release note): `test/busy-port.test.mjs` shows with two
  stand-in apps that the launch refuses or says WRONG, and that a session's write to the other app is refused. The refusal
  has been seen with real Studio Pros too, on all 16 (SPB-261). Opened by hand on a port another app held (11.12.8, 11.13.0 and 11.17.0 beside 11.12.7,
  2026-12-27, SPB-304), none of the three moved: each served no connection at all, its port setting unchanged, up to 2 min 25 s after it opened, while the other
  app went on answering there. A session of the second app is refused at its first read (`hooks/connection-app.mjs`). Not seen with real apps: a move to another port,
  and two Studio Pros on one port at once, which the hook refuses too.

## Studio Pro 11.18.0: the version proof's own test app (SPB-258, 2026-12-23)

`throwaway-11.18.0`, opened by `planning/tools/prove-version.mjs`. What a session does about it is in `studio-pro-11.18.md`;
the full run is `planning/reviews/version-runs/11.18.0.md`. Live answers are kept in `test/fixtures/studio-pro-11.18/`.

| What | Result |
|---|---|
| Tools and commands | 11.17's ten tools. Commands that write: `create`, `create-module`, `update`, `delete-document`; that read: `find-document`, `list-folder`, `read`, `describe`, `check-errors`. `rename`, `list-documents`, `list-modules`: `unknown form`. A comment is refused. |
| `(insert (into prop) …)` | Refused: `into requires the owner's element ID before the list property`. `(into (id "…") prop)` works on 11.17 and 11.18. |
| A read's names | Under `stored-element-shapes` (11.17: `element-shapes`), then a `note` and `elements-with-methods`. `readObjects` reads both, and stops with an error on a heading it doesn't know, where it used to give a document with no names. |
| A flow's read | `parameters` and `objects` on the flow itself (11.17: `objectCollection.objects`, parameters first). `readObjects` gives the older form for both. A loop's body is still a collection. |
| `(describe T :kind …)` | `constructor` (default) or `stored`; `element` is refused. |
| Nanoflows | **Made, read, changed, laid out, checked and deleted over the connection.** One script made a nanoflow with a parameter, a variable, a decision, a message, a microflow call, a JavaScript action call, a merge and a return value; a step was then added and the `layout` method called ("Laid out the nanoflow."); a second one called the first. All on disk at once; `mx check` 0 errors. |
| Rules | Made, read, changed, checked over the connection; a microflow's decision set to a rule call. Boolean or enumeration only. |
| A step the kind can't hold | Refused at the create, nothing made (CE0009): a nanoflow call in a microflow, a Java action in a nanoflow, a commit in a rule. A log message in a nanoflow is accepted. |
| A page button calling a nanoflow | `pg_patch_page` writes it on 11.17 and 11.18, in a new button and in place of another action (`Pages$CallNanoflowClientAction` with its `parameterMappings`); so does a script's `set … :action` on 11.18. (On 11.17 the test app has no nanoflow: the patch took a name that isn't there, and the script refused it.) |
| A page changed by a script, then put back | 11.17 and 11.18: a button removed by `(update Pages$Page …)`, and on 11.18 its action changed, was reported by the page check and put back by `page-guard.mjs revert`, byte for byte. Studio Pro runs an `update` inside a top-level `let` too, though its own instructions say a `let` belongs inside; the suite refuses that for a page. `pg_read_page` of a layout answers `Page not found`. |
| A page's own settings | A script's `(read (Pages$Page …))` gives them all on 11.17 and 11.18: name, documentation, address, pop-up size, class, excluded, the close action. `pg_read_page` leaves out the name, and on 11.18 the address and documentation while they are empty; on 11.17 all of them. A whole-page replace without an address doesn't clear it; a script's `set` does. |
| A page renamed by a script (`set … :name`) | Renamed on 11.17 and 11.18, a home page button that opened it with it; whole-app check clean; renamed back the same way. On 11.17 the call answered `No unit specified in operations`, or ran out of time, though it had gone through. |
| A page deleted by a script, put back | 11.17 and 11.18: made again empty in its folder, then filled by what `page-guard.mjs revert` prints: every value of `pg_read_page` and of the script's read (4 levels) as before, a button that opened it works again, `mx check` 0 errors. |
| `(find-document T Mod.Doc)` | Refused (`there is no module Mod.Doc`): it takes a module, and answers each document with its folder. |
| A caption as a plain string | Refused on 11.18 ("An element of type 'String' cannot be converted to a 'System.Guid'"), under `caption` and `ct:caption` alike; 11.17 takes it under `ct:caption`. Written whole (`Pages$ClientTemplate`) it works on both. |
| Constructors | Activities, decisions, loops and ends take their action, condition, body and return value, so a flow is one script. `mf-build`'s passes work too. |
| A page's read | Layout and widgets under `layoutCall`; languages as `["en_US", "text"]`. A write takes the pair, `/title/translations/0/1`, or the older translation object. A path may start `#widgetName/`. The page guard's put-back gave the page back byte for byte. |
| Handlers (28) | Read: `check_translation_status`, `find_marketplace_modules`, `find_text_usages`, `list_text_containers`, `search_mendix_knowledge_base`. The running app: `mendix_app`, `playwright_status`, 16 `mcp_studio-pro-playwright_browser_*`. Version control: `vc_commit`, `vc_push`. Changes the app: `install_marketplace_module`, `batch_translate`, `reset_translations`. `lib/handlers.mjs` holds the list; a name not on it counts as a change. |
| An imported module | `module Administration cannot be changed`: read-only until *Imported module* is off in its settings. |
| Whole-app `(check-errors)` | Can answer `checking is taking longer than usual; continue and check again later` just after the app opens. |
| Authentication, scheduled events | `is not a document type`. |
| Taking a role off a rule | Refused as on 11.17 (`expected an element ID`; `moduleRoles is a list`). |
| `vc_commit`, `vc_push` | Work with no window: "Committed successfully.", "Push succeeded.", with Studio Pro's note on the commit. With no sign-in saved for the Windows user, a Sign In box holds each step until it is answered, as on 11.17. |
| **The first commit from a new clone** (11.18.0; seen in Studio Pro's own git log on 11.12.2, 11.12.6, 11.15.0 and 11.17.0 too) | Studio Pro resets the clone's line endings once, right after its first commit (`git rm --cached -r .`, `git reset --hard HEAD`, then `mendix.lineEndingResetDone` in the clone's git config): 20 s on the small test app, which took `vc_commit` past the connection's 30 s limit. The commit had landed; `vc.mjs` said so, and to push it. The next commits took their normal time. |
| Two Studio Pros of 11.18.0 at once | Work side by side, each on its own port; closing one leaves the other answering (the proof run's two test apps). |
| Convert to nanoflow, and back | Works both ways with `convert-flow.mjs`, about 80 s each. The menu offers **Convert to microflow** on a nanoflow Studio Pro's own convert made (straight after it too) and on one made over the connection, within a second of the right-click. |
| A convert that found no Convert command (once, in the first full proof run) | Didn't happen again in the same steps. The **likely** reason, not a known one: the menu had closed. Another program's window coming to the front closes it at once (done on purpose on 11.18.0), and the script then read an empty menu as "No 'Convert to microflow' in the context menu". Now the menu is opened again, three times at most, before Convert is pressed. Seen live: a menu closed once, opened again and the convert done, there and back (11.18.0). Shown by tests only: giving up after the third. Evidence: `planning/reviews/spb-258-evidence/convert-back-*`. |
| Convert in an imported (Marketplace) module | **Not offered** on 11.18.0 for the three flows tried, all in `FeedbackModule`: the nanoflows `ACT_SubmitFeedback` and `ACT_Open_Feedback_Modal` and the microflow `SUB_Feedback_Sanitize`. The menu held only Ask agent in terminal, Open, Find usages, Show call hierarchy, Show history, Maia Explain and Add file to Maia Chat. For `ACT_Open_Feedback_Modal` and `SUB_Feedback_Sanitize`, `convert-flow.mjs` converted nothing, exited 1 and printed it (`the context menu of … offered: …`; `convert-back-imported-11.18.0.txt`); `ACT_SubmitFeedback` it refused earlier, for its nanoflow-only step, so its menu was only looked at. With the module's `fromAppStore` set to false through the model service the menu was the same seconds later. What does it is *Imported module* in the module's settings (*Questions left from the version work*, below). On 11.17.0 a flow in `FeedbackModule` was converted. |
| Versions the menu code was run on (SPB-258) | A convert there and back on 11.12.6, 11.15.0, 11.17.0 and 11.18.0. |
| `mx check` | Same options and JSON as the suite uses. |
| Studio Pro's terminal pane | Starting Claude there writes `.mcp.json`, `CLAUDE.md` and `.claude` into the app's folder, naming the connection `mendix-studio-pro` (read from its program files, not run). The suite's hooks watch `mendix`. |

## Studio Pro 11.17.0 — the throwaway's 11.17 copy (SPB-066, 2026-12-09)

`throwaway-1117` in `planning/tools/apps.json`: a clone of the throwaway, `mx convert --in-place` to 11.17.0, its own
local bare remote (bring `refs/notes/mx_metadata` across too, or Studio Pro's fetch fails and `vc_commit` times out).

### Tools

10 tools: `compile_java`, `execute_handler`, `glob`, `lisp_run_script`, `list_modules`, `pg_patch_page`,
`pg_read_page`, `query_handlers`, `read_file`, `write_file`. **Every `ped_*` tool is gone.** The model is read and
written with scripts sent to `lisp_run_script`; the language is the connection's resource
`mendix://studio-pro/system-prompt` (read it before the first script of a session). `lib/lisp.mjs` is the suite's
reader of those scripts and their answers; the suite picks the kind of connection from `studioProVersion`
(`lib/studio-pro-versions.mjs`: 11.17.0 is `script`; 11.12.2, 11.12.6 and 11.15.0 `documents`; the others in the table at the top; else its tool list).

| Command | Does |
|---|---|
| `(find-document Type Module)` | `(documents (Module.Doc "Folder/Sub") ...)` |
| `(list-folder Module "path")` | a folder's documents and subfolders |
| `(read (Type Name :depth N) ...)` | one `read-result` per query, then the signatures that name each value; depth 1-8, default 4 |
| `(describe Type ...)` | a type's constructor (arguments in order, defaults, docs) |
| `(create Type Module "folder" (Ctor ...))` | `Created Module.Doc`; missing folders are made |
| `(update Type Name op ...)` | `set`, `insert`, `remove`, `call-method`; saved only when the whole update succeeds |
| `(delete-document Type Module.Doc)` | `Removed Module.Doc` |
| `(create-module Name)` | a module |
| `(check-errors :type T :document N)` | `No problems found` or `(problems (...) :check N :page (from to total))` |

Handlers (`query_handlers`, 28): translation (5), `install_marketplace_module`, Marketplace search, `mendix_app`,
`playwright_status` and 17 `browser_*` handlers (Studio Pro's own Playwright), `search_mendix_knowledge_base`,
`vc_commit`, `vc_push`.

Document types a script reaches: domain models, view entities, pages, layouts, building blocks, page templates,
snippets, microflows, workflows, enumerations, Java actions, JavaScript actions, database connections, constants,
queues, menus, regular expressions, navigation, project security, module security, data transformers, JSON
structures, XML schemas, project settings, module settings, change data capture, Excel importer templates, import
and export mappings, consumed OData; read-only: document templates, icons, images. **Not reached:** nanoflows
(`'Microflows$Nanoflow' is not a document type`) and scheduled events. Making a nanoflow or a rule (`Microflows$Rule`) is refused that way
on 11.17.0 and 11.17.1 (`version-runs/11.17.0.md`, `11.17.1.md`); scheduled events weren't tried over this call on 11.17.1.

### Results

| What | Result |
|---|---|
| **Does a write save itself?** | **Yes**, create and update alike. A create moved the `.mpr` time and added unit files; an update rewrote the constant's unit file with the new value. No Ctrl+S. `writesSaveThemselves("11.17.0")` is true. |
| `check-errors :document` | **A prefix, and case-sensitive.** `:document MyFirstModule.ZZ_B` and `:document MyFirstModule` both reported `ZZ_Bad`'s error; `:document myfirstmodule.zz_bad` answered `No problems found`. A name that matches nothing answers `No problems found` too: `check-all.mjs` confirms a clean document by reading it (`there is no <Type> named <Name>` is NOT FOUND). |
| Check number (`:check N`) | Stays the same while the model doesn't change (four checks in a row were all `:check 3`). Only a repeat after a write can be stale; the hooks and `check-all.mjs` test that. |
| Error answer | `(problems (Module.Doc Type (error "Invalid Integer/Long value: 'abc'." ("-"))) :check 3 :page (1 1 1))` |
| Read answer | `(read-result (Type Name :depth N) (Ctor (id "8477") value ...))` with `(element-shapes ((signature Ns$Type (prop ...))))`; `readObjects` gives the objects the 11.15 JSON reads gave (fixture `test/fixtures/studio-pro-11.17/`). A missing document is `error: there is no <Type> named <Name>`. |
| A failed command | Later commands answer `(skipped)`; earlier writes stay. |
| `delete-document` | `Removed MyFirstModule.ZZ_Bad`; a whole-app check after it was clean. |
| `pg_read_page` / `pg_patch_page` | Unchanged: the page reads back in the same JSON shape (an extra `depth` is ignored; 11.17 takes `paths`). |
| `mendix_app` run | **Refuses while the model has errors** (`Cannot run the app: the project has 1 unresolved model error(s)`). Takes `timeoutSeconds` (1-120, default 60): with the default, the call outlasted the connection's own limit and nothing started; with 30 it answered `running: true` after 28 s. `app-run.mjs` sends 30 and polls. |
| `vc_commit`, `vc_push` | Work, with no window: 9.9 s and 2.0 s; the commit carries Studio Pro's `mx_metadata` note and the push takes it to the remote. |
| `vc_commit` on **11.15.0** (SPB-069, Ameristar copy) | Two tries on one day waited behind a version-control sign-in box past the connection's 30 s limit; the commit landed (with its note) once the box was cancelled. With the box answered it works, and the suite uses it there since SPB-300 (*Every supported version*, above). |
| The sign-in box on **11.17.0** (SPB-072, SPB-074) | The same box: Studio Pro asks once per Windows user, even for a `file://` remote, and the saved sign-in then covers every remote (a fresh bare remote raised no box). `vc_commit` waits behind it until the connection's 30 s limit and lands once it is answered. Before each `vc_commit` / `vc_push`, `lib/sign-in-box.mjs` looks for it (UI Automation, read-only): a box already showing is refused ("answer Studio Pro's sign-in box first") with nothing sent; a box the commit itself raises can't be seen beforehand; since SPB-306 it is cancelled while the call runs, nothing entered, and git is read afterwards. A look that fails warns and goes on. A busy Studio Pro (its UI thread blocked) gives UI Automation empty answers, not an error, which read as no box (SPB-118's review probe); since SPB-224 the look asks Windows whether any of Studio Pro's windows is not responding (`IsHungAppWindow`, nothing sent to the window) before and after, and counts a yes as a failed look. Since SPB-228 every `Find-Uia` search (uia.ps1, which every Studio Pro UI script uses) makes the same check before and after it. While Studio Pro isn't responding a search waits, asking Windows again every 250 ms, then searches; if it stopped responding during the search, that answer (possibly partial) is thrown away and the search is made again once it answers. The wait is bounded: 300 s for the whole search by default (`-hungWaitSec`, `$UiaHungWaitSec`), the longest loop of any caller in the plugin (sp-merge.ps1's 300 s waits; run-app.ps1's `-TimeoutSec` defaults to 300). Before SPB-228 the managed client waited on a busy Studio Pro as long as it stayed busy, so a search against one busy longer than 300 s now gives up where it used to wait; a busy spell shorter than that ends the same way as before (measured: a 200 s block, search started 7 s in, answered at about 193 s on both). Callers that make one try a round and count a round as one UI Automation timeout (run-app.ps1's wait loop and its one-try Run > Stop check, close-app.ps1 naming what is open) pass 75 s (`$UiaTimeoutSec`), the bound they already stated (one try against a busy window took 132 s before SPB-228, so these give up sooner there; run-app.ps1's dialog check only skips that round, and close-app.ps1 only names what is open). A `Find-Uia` inside another one's filter shares the outer search's deadline, so nested waits don't add up. Only a wait that runs out throws `UiaGaveUpException` (its `.Hung` set), so a polling loop (waiting for a dialog, after Commit and Push) waits instead of failing. The sign-in look sets the wait to 0 (it has 30 s in all) and reports a give-up there as not responding too (`hung: true`). Known limits: a complete answer is thrown away, and the search given up, if Studio Pro stops responding just after the search and stays so past the bound; Windows' 5 s (below) applies to every search too; and not checked at all is an element whose process its runtime id doesn't give (only `42.<hwnd>` and `7.<pid>...` do) searched with no `ProcessId` condition, or with one only inside an `OrCondition` or `NotCondition` (no script searches that way). Untested on a real busy Studio Pro: if one of its visible windows sat on a thread that never takes messages, Windows would call it not responding the whole time and every search would wait the whole bound; an idle 11.17.0 (the Ameristar proof copy) had none (`planning/reviews/SPB-228-evidence/round3-live-1117.txt`). Windows only says so after 5 s without messages, so a block that ends within the look and either starts inside it or started less than about 5 s before it can still read as no box, when UI Automation gave an empty answer meanwhile (the managed client usually waits out such a short block and answers right). A Studio Pro that exits during the look is a failed look too, never no box. |
| Claude's own `vc_commit` / `vc_push` (SPB-153, 2026-12-11, SPB-072's Ameristar 11.17 copy) | Through the suite's real hooks around the real calls: the guard passed the commit (5.5 s, the sign-in look included) and the push (2.8 s); `vc_commit` answered "Committed successfully." after **28.5 s** (close to the connection's 30 s limit; 9.9 s on the throwaway), `vc_push` "Push succeeded." after 4.4 s; after-vc reported the commit with Studio Pro's note and the server level. A push with nothing to push and a commit while the server had a newer commit were denied with nothing sent. Evidence `planning/reviews/SPB-153-evidence/live-proof.txt`. |
| Port registration | `HTTP://127.0.0.1:7800:127.0.0.1/MCP/` and `HTTP://[::1]:7800:[::1]/MCP/` (11.15 registered `HTTP://LOCALHOST:7790/MCP/`); `app-identity.mjs` reads both. |
| A live session with the suite loaded | `describe` passed as a read; a `create` took a restore point and owed a check; Stop was blocked with the 11.17 check command; the session ran it, it came back clean, and Stop let it end. |

### Microflows on 11.17.0 (SPB-070, 2026-12-09)

| What | Result |
| --- | --- |
| `ActionActivity`, `EndEvent`, `ExclusiveSplit` constructors | Take only positions and a caption: `(ActionActivity :action …)` is refused ("has no ':action' argument"). The action, return value and split condition are set by an `update` after the create. |
| A bare `(Microflow "X")` | Created with no objects at all (no start event); `mx check` then fails with CE0107. Create the start and end with it. |
| Object order in a read | Parameters first, then `:objects` in the order created. |
| `update` that fails part way | Saves nothing ("No buffered changes have been saved"). |
| A retrieve's range and sort | Refused on a source built in the script (`DatabaseRetrieveSource` takes only entity, constraint, first-only; setting `:retrieveSource` to a built one fails "Cannot read properties of undefined"). Set `:range` and insert into `sortItemList` on the source Studio Pro made, found by a read. |
| A log's template arguments | Go in the `StringTemplate` constructor (`(StringTemplate ("expr1" "expr2") "text")`). |
| `check-errors` after `delete-document` in the same script | Still lists the deleted document; a check in the next call doesn't. |
| `mf-build.mjs --version 11.17.0` | Every step kind, two flows (`ZZ_MfAll`, `ZZ_MfTest`): `check-errors` "No problems found" and `mx check` "0 errors" on a copy of the checkout. |

### Security, layouts, Java, mappings on 11.17.0 (SPB-071, 2026-12-09)

On `throwaway-1117` (MCP port 7800). `mx check` on a copy of the checkout afterwards: 0 errors.

| What | Result |
| --- | --- |
| New module role | `(insert (into <moduleSecurityId> moduleRoles) (ModuleRole …))` on `Security$ModuleSecurity`: success. |
| Grant a module role to a user role | `(insert (into <userRoleId> moduleRoles) "Mod.Role")` on `Security$ProjectSecurity nil`: success, read back. |
| Take a module role off a user role, or off an access rule | **No form.** `(remove "Mod.Role")`: "expected an element ID"; `(set <id> :moduleRoles (…))`: "moduleRoles is a list". Nothing saved. Studio Pro step for Josh. |
| Access rules (`access-rules.mjs` plan → script → check) | First rule with members built from the entity (2 attributes, 1 association), member rights, add role, XPath, remove rule: each `check` OK and the error check clean. Default rights, allow create also set by hand: success. |
| Layout and snippet | Created and changed (`set` a region, `insert (after …)` a widget, documentation); a page using both via `pg_patch_page`; all `check-errors` clean. `(Text …)` inside a layout resolves to the Text widget: use `(Texts$Text …)`. |
| Java action | Created with return type, parameters inserted (String, Object with entity, Boolean), documentation changed: clean. `.java` written with `write_file`; `compile_java` succeeds (first compile 28 s). A deliberate error: `isError: false`, text says "Compilation failed". |
| JSON structure, import and export mapping | Created; `selectAllElements` + `mapAutomatically` through `call-method`: clean. Automatic mapping created entities `Root`, `Lines`, `Line` (and `Root_1`, … for the second mapping) in the domain model. |
| `check-errors` after `call-method` in the same script | Stale: the export mapping's same-script check reported problems a check in its own call did not. The hooks don't let such a check clear anything (`after-tool.mjs`). |

## Marketplace module updates (SPB-191, 2026-12-22)

On copies of the throwaway on studio-box-2. The skill is `marketplace-update`.

| What | Result |
| --- | --- |
| Update > From file, **11.12.6** | Not in the module's menu, though Mendix's docs say 11.12.3+. Its release notes list lost stored data for 11.12.3 to 11.12.6, fixed in 11.12.7 (not tried). |
| Update > From file, **11.17.0** (App > Tools > Module Overview) | Works, driven by script. Administration 4.3.2 to 4.5.0 with a changed page and a changed style file: stored ids of every entity, attribute and association kept, both changes kept. Refused while anything is uncommitted. |
| What it leaves | 8 conflicts, 7 on documents nobody here had changed; both the old and the new Administrator and User module roles (23 errors, CE1613); widget errors behind those (10, CE0463). |
| A module that brings widgets or a theme (DataWidgets 3.5.0 to 3.11.11) | Works too, though `mx` refuses it as a theme module. Its widget files come up as conflicts, with "Resolve conflict using Local / New". |
| **Changes it doesn't keep** (Atlas_Core 4.1.3 to 4.8.0) | A widget the project had **removed** from three documents came back, with no conflict and no message. A snippet the publisher had moved to a new folder was there twice (CE1613). `check` names both; neither can be repaired over the connection, so a person fixes them in Studio Pro or the update is cancelled. |
| Reading the Changes list by script | Each answer makes Studio Pro refresh it, and afterwards its rows can be blank to UI Automation until a restart; once the refresh raised "Oops! Value cannot be null (Parameter 'item')". All conflicted **files** count as equal, so every one of them reads as the same row. `module-ui.ps1` answers all files at once, and `marketplace.mjs` puts back the ones the project keeps. |
| Deleting the old roles | Only in the module's Security window: the connection answers "an app store module and System are read-only". **Never delete one of two roles with the same name as it is:** Studio Pro counts uses by name, says both are used, and deleting either took the role off about 180 pages, microflows and entities (WorkflowCommons), or off the app's user roles (Administration), with no error. Rename one first: every use goes with one of them and the other deletes without a question (WorkflowCommons), or the module's own uses stay with one and the app's user roles go with the other (Administration), which then can go because user roles can be given the role back over the connection. Then the name is put back. `marketplace.mjs` does this and compares access after. |
| A big module (WorkflowCommons 4.3.0 to 4.12.0, on a copy of Titan Time) | 35 documents and 1 file in conflict, resolved in one run. Three documents share one name (page, template, building block); Studio Pro's list doesn't say which is which. Two pages both sides had changed were merged by Studio Pro, both changes kept. |
| Closing Studio Pro mid-update | The update is still open afterwards, Commit and Cancel update included. |
| `vc_commit` mid-update | Times out behind "use the module update bar to commit". The bar's Commit has "Commit locally". |
| Cancel update | Back to the last commit, 0 files changed. Anything uncommitted is thrown away. |
| `mx module-import --import-mode update`, **11.17.0** | Fails on every real update: "Specified method is not supported". 11.12.6's `mx module-import` only adds. Mendix also lists lost stored data for it from 11.16.1 to 11.18.0. |
| `mx update-widgets` | Clears CE0463, app closed. Needs the .mpr's full path: a bare file name fails with "Value cannot be null (Parameter 'path')". |
| The version shown afterwards | The publisher's own label from inside the package (Administration 4.5.0 says 2.0.1), or none (DataWidgets, WebActions). |
| `install_marketplace_module` with `replace` | Not tried. It doesn't merge. |

## Moving an app to a newer Studio Pro (SPB-192, 2026-12-22)

11.12.6 to 11.17.0 on studio-box-2, on copies of the throwaway and of Titan Time. The skill is `upgrade-studio-pro`.

| What | Result |
| --- | --- |
| `mx convert --in-place` with the new version's mx | Works: 17 s on the throwaway (0 errors before and after), 67 s on Titan Time (0 before, 37 after). Java stayed 21; 11.17 calls Java below 25 deprecated for deployment (CW2512). |
| The 37 errors | One kind (CE0456, "Condition for visibility needs to be updated") in one Marketplace module: a newer Mendix has more workflow step types than WorkflowCommons 4.3.0 knows. Updating it to 4.12.0 mended all of them; the app then had 0 errors, built, started and answered on 11.17.0. |
| `mx convert` **killed while saving** | Leaves the model half converted, and `mprcontents/mprjournal_*`, which the app's `.gitignore` hides. Putting the files back with git isn't enough: the next program to open the app plays that journal into it. So `upgrade.mjs` converts in a copy (a git worktree) and switches the app only afterwards. |
| A branch only this machine has | Studio Pro 11.17.0 can't open the app on it: "Oops! Unable to find 'system' property in 'system'", no lock file, though its connection answers. With the branch on the server, even at an older commit, it opens. `convert` puts the name there. |
| The first opening in the new Studio Pro | Rewrites `vendorlib/vendorlib-sbom.json` by itself, and a module update then refuses because the checkout isn't clean. `upgrade.mjs opened` commits it. The first local run can rewrite a generated Java file's line endings too. |
| `mx export-update-assistant` | Said "no deprecations" where `mx check -d` listed them, so the report uses `mx check -w -d -j`. |
| The first build in a new version | Outlasts the connection's 30 s limit on a call: "Request timed out", while the build goes on. |
| Not tried | Any other pair of versions, Mendix 9 or 10, an app under SVN (refused), going back after the app's database was moved up. |

## Action files a start rewrites (SPB-299, 2026-12-24)

On the test apps of **11.12.6 and 11.17.0** (first made in 11.12.2, some modules older), both alike. In a hands-off run
`commit.mjs` deals with it (`autonomous/reference/run.md`, *Action files Studio Pro rewrote by itself*).

| What | Result |
| --- | --- |
| When | The first Run Locally each time Studio Pro is opened, for as long as the committed files are out of date: 50 files under `javascriptsource/*/actions` and `javasource/*/actions`. Not opening the app, not a model change, not Studio Pro's own commit (its window on 11.12.6, `vc_commit` on 11.17.0). |
| What changes | The text around the hand-written code: header, comments, line ends, `export`, a missing empty `EXTRA CODE` block, the imports Studio Pro needs itself. The `USER CODE` and `EXTRA CODE` text was the same in all 50. `GetStraightLineDistance` lost its default unit, which its module had written outside the marks. |
| Put back **while that Studio Pro is open** | It takes them for up to date and doesn't write them again, so the next start fails with a Warning box, "Compilation of Java actions failed". The box's own details weren't opened. The likely cause: two of the old Java files import `com.mendix.webui.CustomJavaAction`, which no jar of either install holds (369 on 11.12.6, 374 on 11.17.0, none with a jar inside; there is only `com.mendix.webui.internal.component.CustomJavaActionDelegate` and its like; `planning/reviews/spb-299-evidence/review-2/custom-java-action-jars.txt`), and `compile_java` on the committed files fails on just those two lines (next row). Close Studio Pro and open it again: the next start writes them and works. |
| `compile_java` before the first start (11.17.0) | Rewrites nothing, and fails over the out-of-date files: `cannot find symbol ... class CustomJavaAction`, twice. Start the app once first, then compile. |
| Put back, then committed | They aren't in Studio Pro's commit and it doesn't write them again; the next start does. |
| What a hands-off commit leaves out | What the run's own scripts saw a start change and nobody changed since (`start-record.mjs`), when the change is only what Studio Pro makes by itself: header, layout, the documentation above a JavaScript function and the few changes of code above (`generated-text.mjs`; all 50 on each of the 16 versions). A comment of somebody's outside the marks that the start dropped doesn't change that: the file is left out, so the commit keeps the comment. Committed whole and named instead: a changed or new file nobody recorded the start of (started by hand, or the command was killed), one the ticket changed before or after the start or whose action it changed, one a start removed, one in which more changed (the model was changed in a commit of its own, say, or a constant outside the marks was dropped), and all of them in an app whose model can't be read for changes (MPR v1). An edit of the ticket's outside the marks that a start took out is named with its kept copy, also when the file is then just as committed. |
| Why it stops there (SPB-314) | In those cases a rewrite and a person's edit look the same, and an edit must never be left out. MPR v1: whether the ticket changed the file's action can't be read. A start by hand has no picture from before it; a killed one has no end, so a later edit looks like its work. In a session Josh drives he picks what he commits, so his commit takes every changed file. |
| Starting a ticket, or merging, over such files (SPB-307) | A start by `run-app.ps1` or `app-run.mjs` in Josh's own session is on record too (`.claude/state/autonomous/session-starts.json`). `start.mjs` and `merge.mjs` put back what it wrote and nobody changed since, by the same rule, except that a dropped comment stops them, and when nothing is staged, copies in `session-set-aside/`, when nothing else is changed; with Studio Pro open `start.mjs` leaves them and the ticket's commit does it (on MPR v1, where no commit can, it refuses and asks to close Studio Pro). A start pressed in Studio Pro itself isn't on record, so its files still stop both. |
| How long the copies of such sessions stay (SPB-324) | `session-starts/` and `session-set-aside/` keep a copy for 90 days after it was last kept; the next recorded start of the app then removes it (`old-copies.mjs`), as it does entries of `session-starts.json` that old and damaged records moved aside (`session-starts.json.damaged-*`). A copy or entry stays longer when its file has an uncommitted change (a merge or a new ticket goes by it then), when a ticket that isn't finished started before it was made or names it, or while a start is still open. A ticket is finished when its run ended as done or, without a run, when its commit is on the remote; one parked since then, by its run or a merge, or whose run was picked up again isn't, and a stopped or abandoned one never is, so one such ticket keeps everything newer than its start. When a record can't be read, nothing is removed and a note after the start names the file. A ticket's own files in `tickets/` aren't touched, the `*.earlier-*` ones of an earlier try too: they hold copies of its edits. Two limits: a rewritten file that was stashed and is taken back after its entry went stops a new ticket or a merge, as any edit does (nothing is lost); and a clock set far ahead makes everything look old, so a start of the app then can remove copies early. |
| What it can't see | An edit outside the marks made **while** a start is running is seen by its text: a run commits the file whole and names it, and in Josh's own session it stops `start.mjs` and `merge.mjs`. Not seen: one to the documentation above a JavaScript function, which Studio Pro writes from the model, or to the layout alone (blank lines, indents), also in a file that start didn't write; the record can't tell that. The file is left out or put back, with a copy kept. |

## mf-build's step kinds on 11.12.6 and 11.15.0 (SPB-056, SPB-099, 2026-12-11)

`planning/tools/prove-mf-build-steps.mjs` built five flows with `mf-build.mjs` and sent them over the connection
(create, then each update in order): on the throwaway (**11.12.6**, module `MyFirstModule`, with a stand-in
`UnitTesting` module holding `ReportStep` and `AssertUsingExpression`, also built by mf-build) and on an Ameristar
Orion X copy (**11.15.0**, module `Main`, its real `UnitTesting`). Test entities `ZZ056_Item` and `ZZ056_Tag`, an
association and a queue were made first. Evidence `planning/reviews/SPB-056-evidence/` (the payloads sent and
`mf-build-steps-<app>.json`). Everything was thrown away afterwards.

| What | 11.12.6 | 11.15.0 |
|---|---|---|
| `ZZ056_All`: var (Integer, String), create (commit No), change with refresh, commit with and without events, retrieve by XPath with range 0/10 and two sorts, retrieve first, retrieve by association, count, log (Warning, two arguments), call with `out`, set, queued call with a fixed retry, report, assert, a split ending in an end with a value, a split that merges, delete; Integer and Object parameters; Boolean return value | Sent, `mx check` 0 errors, `--compare` matches (27 objects, 25 flows, 29 operations in 3 calls) | The same |
| `ZZ056_Helper` (Integer parameter, Integer return, an end with a value) and `ZZ056_Void` (returns Nothing, documentation) | 0 errors, matches | 0 errors, matches |
| **Positions sent as `x`, `y`** | **Ignored**: the flow was correct (0 errors) but every object read back at 0,0. The 11.12.6 constructor takes `relativeMiddlePoint: {x, y}`; mf-build now sends that on 11.12.6 (and on 11.12.2 since SPB-134, below), and the positions read back as sent. | Taken as sent. |
| `ped_read_document` with `depth` | **Refused** (`Unrecognized key: "depth"`); a read gives one level below its path. `lib/mcp.mjs` `readDocument`, which every suite script that reads to a depth goes through, reads path by path there (level by level, up to 25 paths a call, budget 120 s with 2000 calls as a backstop; answers matched by path; the refusal is remembered per connection). Seen live on 11.12.6 (2026-12-11): 25-path batches, 4 to 14 calls per microflow or domain model, a 27-object flow in 14 calls and 174 ms (`SPB-056-evidence/round2-live-reads.txt`). | Taken. A deep read leaves some stored values out (a `CreateVariableAction`'s Integer `variableType`, a create's `commit: "No"`, a Void `microflowReturnType`); each reads back by path. |
| How a value reads back | A variable type as `{$Type: "DataTypes$IntegerType"}`; a by-association retrieve as `retrieveSource: AssociationRetrieveSource {startVariableName, association}`. `--compare` matches both. | — |
| Writes save themselves | Yes (`save-app.ps1` not needed) | Yes |
| **SPB-099: a queued call to `ZZ056_Helper` (returns Integer)** | `mf-build.mjs` refuses, exit 2, nothing written: "returns an Integer; only a microflow that returns Nothing can run on a task queue (Studio Pro: CE7033)". A queued call to `ZZ056_Void` builds. | The same |

## mf-build's step kinds on 11.12.2 (SPB-134, 2026-12-11)

The same proof on `tt-proof` (a Titan Time copy, **11.12.2**, on the laptop), module `ZZ_SaveTest`, the app's own
`UnitTesting`, saved with `save-app.ps1` after the sends (11.12.2's updates stay in memory until a save). Evidence
`planning/reviews/SPB-134-evidence/`: round 1 with mf-build as it was (`*-round1.*`), the probe of the two shapes
(`probe-mf-build-1112-2.mjs`, `probe-1112-2-tt-proof.json`), round 2 after the fix (`mf-build-steps-tt-proof.json`).

| What | 11.12.2 |
|---|---|
| **Positions sent as `x`, `y`** (round 1) | **Ignored**, as on 11.12.6: every object read back at 0,0. Sent as `relativeMiddlePoint: {x, y}` (probe, then round 2) they read back as sent. mf-build now sends `relativeMiddlePoint` on 11.12.2 too. |
| **A retrieve's range** | **Can't be set over the connection.** The `byDatabaseQuery` constructor gives the source a `Microflows$ConstantRange` (`singleObject: false`, all objects). Setting `range` to a `CustomRange` is refused ("Cannot set element-valued property 'range': it already has a non-null value", success-shaped, `failed (1 of 1)`); setting it to `null` first is refused too ("only allows new or detached elements"), in one call or two; a `range` key inside the constructor is accepted and dropped; a whole `RetrieveAction` element with a `DatabaseRetrieveSource` is accepted and becomes an empty by-association retrieve. In round 1 the call holding the range failed part way (`partially succeeded (2 of 3)`) and the script stopped sending that flow, so the next call (the second sort item and the log's second argument) was left unsent, and `mx check` found `CE0720`. mf-build now refuses a range on 11.12.2, exit 2, nothing written. |
| `ZZ056_All` without the range (round 2): every other step kind, sort items included, Integer and Object parameters, Boolean return | Sent (create + 3 update calls), saved, `mx check` 0 errors, `--compare` matches (27 objects, 25 flows, 28 operations in 3 calls; read path by path in 14 calls) |
| `ZZ056_Helper`, `ZZ056_Void` | 0 errors, match |
| `ped_read_document` with `depth` | Refused, as on 11.12.6; `--compare` reads path by path (4 to 14 calls a flow) |
| **SPB-099: a queued call to `ZZ056_Helper` (returns Integer)** | Refused, exit 2, nothing written (the by-path read of `/microflowReturnType` works on 11.12.2); a queued call to `ZZ056_Void` builds, and `ZZ056_All`'s queued call with a fixed retry passes `mx check`. |
| Deletes through the model service | Reached disk without a save. Round 1: `mx check` after the sends and the save was 1 error (`CE0720` in `ZZ056_All`); the clean-up deleted the flows through the model service with no save after it, and `mx check` (which reads the disk) was then 0 errors. |

## A Call Java Action on a task queue, 11.12.6 and 11.15.0 (SPB-053, 2026-12-09; SPB-092, 2026-12-11)

On the throwaway (11.12.6), module `MyFirstModule`, with `mx check` after every step
(`planning/tools/prove-queue-commands.mjs` and `probe-queue-return-types.mjs`; evidence `planning/reviews/spb-053-evidence/`):

| What | Result |
|---|---|
| `jobs.mjs queue-use` on a Call Java Action (fixed retry, exponential retry), `queue-off`, `queue-use` again, `delete queue` | All pass, each read back as written, 0 errors after every step. The queue setting sits on the Java action call itself. |
| **A queued call to a Java action that returns a value** (`FeedbackModule.XSS_Sanitizer`, String) | **`CE7038`** "A Java action used for background execution must have a return type of 'Nothing'." The write itself is accepted and reads back. `queue-use` now refuses it. |
| **A queued call to a microflow that returns a value** (Boolean) | **`CE7033`** "A microflow used for background execution must have a Microflow return type of 'Nothing'." `queue-use` refuses it too, and so does `mf-build.mjs` before writing (SPB-099). |
| Create a Java action (no parameters, returns Nothing) through the **model service** (`POST /model/units`, `JavaActions$JavaAction`) | Created, 0 errors (the connection refuses this, rows below). Not built or run; no `.java` was written. |
| **11.15.0** (SPB-092, an Ameristar Orion X copy, module `Main`; evidence `planning/reviews/SPB-092-evidence/`) | Observed: the model service created `Main.ZZ053_JA_Void` (no parameters, returns Nothing; 0 errors), and a queued call to it was 0 errors; `queue-use` with fixed and exponential retries, `queue-off` (and its refusal when not on a queue), `queue-use` again and `delete queue` all pass, 0 errors after each of 26 steps; a queued call to a Boolean microflow is `CE7033`. `queue-use` refused `FeedbackModule.XSS_Sanitizer` (String) by its own check, before writing, so **`CE7038` was not observed on 11.15.0**: no queued call to a value-returning Java action was written there. |

## Queues, scheduled events and new microflows on 11.12.2 (SPB-055, 2026-11-19)

On `tt-proof` (a Titan Time copy, 11.12.2), module `ZZ_SaveTest`, with `mx check` after every step
(`planning/tools/prove-*.mjs`; evidence `*-tt-proof.json` in `planning/reviews/spb-051-evidence/` and `spb-052-evidence/`):

| What | Result |
|---|---|
| Queue and scheduled-event schemas (`ped_get_schema`) | Identical to 11.12.6 (`schema-11.12.2.txt`). |
| Queues through the model service, `jobs.mjs` queue commands, `restructure.mjs` on queues | All pass, 0 errors after every step. |
| Scheduled events through the model service, `jobs.mjs` event commands, `restructure.mjs` on events | All pass, 0 errors after every step. |
| **Create a microflow with `returnType: "Void"`** | **Refused** on 11.12.2 (and 11.12.6, row below): `Validation errors ... {"/returnType":"Expected an object, got string"}`. `{type: "Void"}` works. `mf-build.mjs` picks the shape by version. |
| **A refused create's reply** | Not flagged an error: `Creating documents failed (1 of 1):` / `ERROR: ...` in the text. Read the text. The after-write hook reads it too (SPB-058): a document a refused create's reply says wasn't made owes no error check and no save. Creates only: a refused update, page patch or module create keeps its check, since a remove can persist. On 11.15 a refused create may arrive as a tool failure, and so stays tracked (safe; SPB-058 fixes the 11.12 reply shape). **Captured live on 11.12.6** (SPB-089): `isError: false`, one text item, every refused document on its own `ERROR: '<Module.Doc>': <reason>` line (a "cannot be created." reason ends with a trailing space, a validation error's doesn't), then a `<system-reminder>` line. Three shapes: `Creating documents failed (1 of 1):`, `Creating documents failed (2 of 2):` (two ERROR lines), and `Creating documents partially succeeded (1 of 2). Failures:` (only the refused one named; the other was made). The refused document isn't in the model afterwards and an error check of its name answers `Could not find '<Module.Doc>'`. The hook reads all three as it should (`test/fixtures/studio-pro-11.12/`). |
| **Does a write save itself?** | **The create does, the updates after it don't.** After `ped_create_document` the `.mpr` time moved; after `ped_update_document` it didn't, the model service read the change but `mx check` saw `CE0008 No action defined`. `save-app.ps1` saved it (confirmed by the `.mpr` time) and `mx check` went to 0 errors. So `writesSaveThemselves("11.12.2")` stays false. |
| A queued call built by `mf-build.mjs` (with and without a retry), sent over the connection, then saved | Passes on 11.12.2, 11.12.6 and 11.15.0. |

## Converting a flow in a Marketplace module on 11.12.6 (SPB-034, 2026-12-21)

The throwaway on studio-box-2 (Studio Pro 11.12.6), a test microflow put in the Marketplace module `Administration`
(version 4.3.2, in its folder `User Management/User`) and another in `MyFirstModule`, both removed afterwards.
Evidence: `planning/reviews/SPB-034-evidence/`.

| What | Result |
|---|---|
| Where Marketplace modules are in the App Explorer | Under the App's own row (`App 'SPB Throwaway'`), in a **Marketplace modules** group, after Settings, Security, Navigation, System texts, Maia and Styling. With the App's row closed, neither the group nor its modules have a row at all, so `convert-ui.ps1` before SPB-034 failed "Module row 'Administration' not found" and `convert-flow.mjs` fell back to asking Josh (`1-before-fix-marketplace.txt`). |
| The rows' expand buttons | A Toggle pattern only: toggling it through UI Automation flips the button's state and arrow but **doesn't open the row** (the rows below don't appear), and the arrow's image id stays `ExpandPath` open or closed, so a row still doesn't say whether it's open (as SPB-063 found). Clicking the row and pressing Right does open it. |
| **The App Explorer's search box** (AutomationId `SearchBox`, the Value pattern's SetValue, no keys) | Shows every row whose name contains the text, with all its ancestors **opened**: the App's row, Marketplace modules, the module and its folders. Emptying it shows the whole tree again, those rows usually still open (after a convert the tree was once shown closed again). The box sits in the App Explorer's own tool window; other panes have boxes of the same id, so it is found from a row upwards, never by a search of the main window. |
| Row icons | Each row has an Image whose automation id is its kind. Top-level rows, App Explorer collapsed (`8-row-icons-11.12.6.txt`): `Project` (the App), `Module` (an app's own module, the theme module too), `ModuleNotEditable` (System). Deeper rows, shown by a search (`12-row-icons-deeper-11.12.6.txt`): `ModuleImported` (the Marketplace modules group, and the Marketplace module Administration), `ModuleResource` (the Marketplace module FeedbackModule), `Folder` (folders in both), `Microflow` (the probe flow), `Nanoflow` (FeedbackModule's `ACT_SubmitFeedback`). Beside it a row may have `ExpandPath` (its arrow) and a change marker: `RevNormalSmall` (unchanged), `BulletOrange` (changed), `AddSmall` (added). A search shows folders on the way down, so a folder named as the flow is passed over by its `Folder` icon, and a row counts as a module's only with a `Module…` icon: a folder named after another module (which a search opens) is neither that module's row nor the end of the module it sits in (review of SPB-034; proven on a stand-in, `test/convert-ui-search.test.mjs`). |
| **Since SPB-034** `convert-flow.mjs` on the Marketplace flow, App Explorer collapsed first (Collapse All) | Converted to a nanoflow and back with no click from Josh; each read-back confirmed (`2-marketplace-to-nanoflow.txt`, `3-marketplace-back-to-microflow.txt`). A `WARNING:` line before and after names the module and its version and says an update from the Marketplace undoes the conversion. The ordinary module round trip still works, and text already in the search box (`ZZ_H`) was given back (`4-ordinary-module-round-trip.txt`). |
| **Since the second review** (round 3, the final code) | The same Marketplace round trip and an ordinary module's (`MyFirstModule`), each from Collapse All: exit 0, each read-back confirmed with "no other flow changed", and the script printed the row it right-clicked, "still selected" (`13-round3-live.txt`). The rows are the App Explorer grid's only (the throwaway's main window held 19 rows, 14 of them the App Explorer's: `12-row-icons-deeper-11.12.6.txt`); every row reports the SelectionItem pattern, which the check before pressing Convert reads. |
| After each convert | Studio Pro opens the new flow in an editor tab with its "add an activity" list showing on the flow's line; nothing is pressed in it and the next convert and save went through with it open. |
| Time | About 30 s for `convert-ui.ps1` (the search took about 16 s of it); one run waited more than 3 minutes before it went on, which didn't repeat (`5-timing.txt`). |
| When the search doesn't bring the flow up | If no row of that name shows within 10 s, or none shows under the module's row, the box gets its text back and the script opens the module's row as before SPB-034 (proven on a stand-in only). The wait counts the filter as run once a row of that name shows and the rows on screen stayed the same for two looks after changing, or for three looks when they didn't change (the box's earlier text, `MF_Prob` for `MF_Probe`, already showed them). The module's row and the flow are looked for a page at a time from the top of the App Explorer's own grid, so a module below the first screen of results is reached (stand-in: 15 Marketplace modules ahead of it). |
| The row under the menu | Before pressing Convert the script checks the row it right-clicked is still there, still named as the flow, selected, the only row selected, and under the module; otherwise it presses Esc and fails "Not converting: ..." with nothing converted (stand-in: another row selected, a refresh that drops the row). The read-back in `convert-flow.mjs` and `convert.mjs` also fails if any other flow appeared or went. |
| Not tried | A Marketplace module's flow on 11.12.2 and 11.15.0 (an ordinary module's round trip passes there; 11.17.0 is the next section); a hands-off `convert.mjs` run against a real Studio Pro (its warning is proven against a stand-in model service, `test/convert-ui-search.test.mjs`). The first live runs (`2-` to `4-`) were made with the first version (`edb46d15`); the round-2 live run (`9-round2-after-review.txt`, cleanup `10-round2-cleanup.txt`) with the first review's fixes (`f0f6df22`: module icon, fallback, the wait); the round-3 run (`13-round3-live.txt`, cleanup `14-round3-cleanup.txt`) with the final code. The fallback, paging, the other-pane rows and the row check are proven on stand-ins only. |

## Turning a microflow into a nanoflow and back on 11.17.0 (SPB-292, 2026-12-24)

`throwaway-11.17.0` on studio-box-2. Evidence: `planning/reviews/spb-292-evidence/`.

| What | Result |
|---|---|
| Before SPB-292 | `convert-ui.ps1` found "no App Explorer rows" and converted nothing (SPB-256's run). |
| The App Explorer on 11.17.0 | A web page (its address holds `/component/app-explorer/`), not the grid of earlier versions; Find Results is another (`/component/find-results/`). 11.16.0 passes the same way (SPB-259's run). The script knows it by that address, never by a row or a version number, and when the page isn't there (its tab behind another) it refuses. Each row is a TreeItem named by its label (`MyFirstModule`), whose automation id **ends in the document's own id in the model** (the name of its `.mxunit` file). In it is a DataItem named `Expand X X` or `Collapse X X` for a row that can be opened, a module's with its version after it (`Expand MyFirstModule MyFirstModule [1.0.0]`, `Collapse Administration Administration [mp 4.3.2]`), and just `X` for a flow or page (`row-names-11.17.0.txt`). |
| Icons | No automation ids, so a folder can't be told from a module or a flow by its icon, as it is on 11.12.6. |
| The search box | One box named `Search.`, with no `SearchBox` id. Setting its value filters as on 11.12.6 and opens the rows on the way; emptying it closed them again. |
| Which row is converted | The one with the flow's own id, which `convert-flow.mjs` and `convert.mjs` pass on (`-DocId`). An id no row has, no id, or rows that carry no ids: refused, nothing converted. |
| `convert-flow.mjs`, there and back | Works for `MyFirstModule` and for the Marketplace module `Administration`, with 33 flows of like names in the app: `MF_Twin` in both modules, `MF_Twin2`, and 30 `MF_Twin_<n>` in `Administration`, which put `MyFirstModule`'s below the first screen of results. Each time only the flow asked for changed. About 80 to 105 s a convert (`live-11.17.0.txt`). |
| When the search shows nothing | Opening the module's row and finding the flow under it works too (tried live by making the search show nothing). |
| A flow in a folder, or in a Marketplace module, below the first screen of results | Works, there and back: `MF_Twin` in `MyFirstModule`'s folder `Exports` and in `FeedbackModule`, with 30 flows `MF_Twin_<n>` in `Administration` ahead of them, a folder `MF_Twin` in `MyFirstModule` and a folder `MyFirstModule` in `Administration`. The results are paged through by the flow's id (`live-review-11.17.0.txt`). |
| The App Explorer scrolled down inside a module of 60 added flows, no App or module row in the tree, with Find Results open and naming that module | Works, there and back (`live-scrolled-11.17.0.txt`). Emptying the search box leaves open the module around the selected flow. |
| A flow that something else calls | The same warning as on 11.12.6: nothing is converted, exit 3, and each usage is printed (`USAGE: 1 \| MyFirstModule \| ACT_Order_Caller \| ...`). Find Results is a web page too, with a grid `Find results table` (`find-results-11.17.0.txt`). It may hold only the rows near the screen; then a last line says how many more there are (stand-in only). The page says which flow its list is for: a list for another flow, or an earlier search's rows still showing, isn't printed, and a line says it couldn't be read (stand-in). |
| Not tried | A hands-off `convert.mjs` run; more than one usage on a real Studio Pro. |

## Copied checkouts need a git remote (SPB-023, 2026-11-16)

| Version | What | Result |
|---|---|---|
| 11.15.0 | A copied checkout (proof copy) with no git remote, opened in Studio Pro | Studio Pro shows "Oops: Unable to find 'system' property" and every MCP call returns HTTP 400 |

Fix: give the copy a local bare repo as its remote, never the team server:
`git init --bare <copy>-remote.git`, then in the copy `git remote set-url origin <path to that bare repo>`
(or `git remote add origin ...` if it has none).

## Commit locally and the version-control sign-in box on 11.12.6 (SPB-150, 2026-12-17)

`spb-throwaway-b` on studio-box-2, a local bare remote, a Windows user with no saved version-control sign-in. Each
UI step logged with HEAD and the bare remote's `main` read after it. Evidence: `planning/reviews/SPB-150-evidence/`.

| What | Result |
|---|---|
| **Commit locally** (the unnamed arrow beside Commit and Push, then its menu item), server level, model change, multi-word message; again with quotes, `&`, `%` and a colon in it | Committed here only: HEAD moved, the bare remote's `main` didn't, the commit isn't in the bare at all; message kept exactly; Studio Pro's `mx_metadata` note on it. |
| The same with the **server one commit ahead** (the main button reads Commit and combine) | Committed here only, on top of the old HEAD (3 ahead, 1 behind afterwards); nothing pushed or combined. Studio Pro fetched first, so `origin/main` moved to the server's commit. |
| The suite's own `sp-merge.ps1 -Step commit -Local`, server ahead; and `vc.mjs pull`'s commit-first | Same: `committed locally`, nothing reached the bare. **Run through a proof copy of the plugin** (`planning/reviews/SPB-190-evidence/ui-override.ps1`: HEAD's scripts plus one override that cancels the Sign In box and hides it from the scripts), because this Windows user has no saved sign-in: the shipped scripts stop at the box. With SPB-047's rounds (laptop, saved sign-in, shipped scripts) that is 8 local commits through this menu, none pushed. |
| Commit locally with the **message box left empty** | Nothing committed: the Commit window stays open with "Please enter a descriptive commit message." Studio Pro doesn't fill in a message of its own. |
| `BranchName` in the commit's note | `""` for Commit locally **and** for Commit and Push, so the note can't tell afterwards which button made a commit. |
| Brookfield's commit on 2026-12-11 (Team Server remote: "changes" and pushed, after the script chose Commit locally) | **Not this menu (SPB-200, next section).** The script never reached Commit locally: it died before the arrow and left the Commit window open, and Commit **and Push** was later pressed in it with "changes" typed in. Nothing here says Commit locally pushes on a Team Server; it still hasn't been tried against one, so don't use it on a real project's checkout as a no-push guarantee beyond what `vc.mjs pull` already does. |
| **The Sign In box** ("Please enter the username and password for the version control server", App repository address `file:///…-remote.git`, Username, Password, Keep me signed in Yes/No, Sign in, Cancel; no automation ids) | Shows at Version Control > Commit over Prepare commit, and again after Commit locally is pressed, even for a local remote. **Cancel doesn't end the step:** Studio Pro opens its Commit window about 4 s later anyway, and a commit or push to a local remote then goes through. **So on a Windows user with no saved sign-in the shipped scripts stop at the box** every time, until Josh signs in once with "Keep me signed in" (in each Studio Pro version: the sign-in is kept per version). What `vc.mjs` then reports, read from git, is in the next section (SPB-243): a step may have landed anyway. Before SPB-150, `sp-merge.ps1` failed at once and left the Commit window open. Now every place `sp-merge.ps1` and `sp-commit.ps1` meet the box goes through `ui.ps1` `Close-AfterSignIn`. **Before anything is done** (the box at a commit's, merge's or revert's first window) it cancels the box and every window that follows it (Prepare commit, Commit, the step's own window) until none has shown for 15 s, at most 60 s. **Once a step is under way** (a push's result, the pull's wait, a combine, after the commit button in `sp-merge.ps1` Wait-CommitClosed and `sp-commit.ps1`) only the box is cancelled: Studio Pro's own windows (Commit, Committing, Pushing, Pull, Rebase complete) are never pressed mid-operation, and the step fails as "didn't finish ... check git log" (Wait-CommitClosed first waits for the commit to settle within its 3 minutes; one that settles is read from git). A **Warning** is never closed by it (its answer stays SPB-050's, never Yes). Afterwards every window of that Studio Pro still open, whether it closes it or not, is named as possibly still open; nothing is pressed on a window it doesn't know. **Limits:** a window opening more than 15 s after the last one isn't seen; windows that keep reopening until the 60 s cap, Studio Pro not answering UI Automation, or Studio Pro closing meanwhile are reported as possibly still open or not finished, never clean. Proven on stand-in windows (`test/sign-in-box-close.test.mjs`); live, only the Commit window path on 11.12.6 (`sign-in-box-after-fix.txt`, recorded with 46033bc's code, before the review fixes). A real Team Server with no sign-in wasn't tried. |

## Why Brookfield's commit was "changes" and pushed (SPB-200, 2026-12-21)

**Cause: a Commit window left open by a failed script, then Commit and Push pressed in it by hand.** Read from the
laptop's own records (read only): Brookfield's git log, reflog and notes, Studio Pro 11.12.6's git log
(`%LOCALAPPDATA%\Mendix\log\11.12.6\git\git.log.4.txt`) and main log, and the one-off script itself
(`C:\Users\Josh\sb\bf-commit-local.ps1`, kept on the laptop). Evidence: `planning/reviews/SPB-200-evidence/`.

1. 15:20:47 (laptop time, UTC-6) the script opened Version Control > Commit; Studio Pro's log shows the window ready
   at 15:20:50.
2. The script looked the message box up by its id alone (`FindFirst` on AutomationId `Message`, no type). On 11.12.6
   the **GroupBox around the message box has the same id** and comes first, so it got the GroupBox, which has no value
   to set: `Set-Text` threw "Unsupported Pattern" and, with `ErrorActionPreference Stop`, the script ended there,
   **before the arrow and before Commit locally**, with the Commit window still open and its message box empty. (The
   suite's scripts always ask for a text box, `Find-In $d 'Message' $CT::Edit`; this was the one-off's own lookup.)
   The throw also skipped the line that tells `sb-run.ps1` the script finished, which is why that run "timed out with
   no output kept".
3. For 3 minutes Studio Pro ran no commands other than its own status polling: nothing was pressed.
4. 15:23:59 a commit button was pressed in that window. Its git commands are the same as those of the window's opening
   at 15:20:47 (user name and email, `log @{u}..HEAD`, `remote -v`, a fetch); what marks it as a press is that the
   main log has **no "Commit content synchronization" line** after it, where each opening (15:18:46, 15:19:34,
   15:20:06, 15:20:47) has one about 3 s later. That missing line is also the only sign the press was made in the
   script's window from 15:20:47 rather than in a newly opened one. The commit was made at 15:24:13 (author time
   15:24:02 UTC-6), and **at 15:24:14 Studio Pro ran `git push --quiet origin refs/heads/main:refs/heads/main
   refs/notes/mx_metadata:refs/notes/mx_metadata`**; `origin/main` moved "update by push" at 15:24:29.
5. **The button was Commit and Push, not Commit locally.** Besides the push itself, the commit has Commit and Push's
   mark on 11.12.6: its `mx_metadata` note was written by libgit2 ("Notes added by 'git_note_create' from libgit2", a
   notes reflog entry with no message), as on spb-throwaway-b's two Commit and Push commits (8028973, a497061). Commit
   locally writes its note with git itself (`git notes --ref=mx_metadata add --force`, "Notes added by 'git notes
   add'") and runs a fetch, not a push, after the commit. (Times in UTC and `BranchName ""` don't tell them apart:
   both buttons write them.)
6. **"changes" was typed by whoever pressed it**: the script never set a message (step 2), Studio Pro refuses an empty
   one (SPB-150 round 4) and doesn't fill one in, and no other script is known to have run then. Most likely a person at the
   laptop's desktop (the laptop was on a phone hotspot at the time), who found a Commit window open and
   pressed its main button. Not confirmed with Josh.

**What changed (SPB-200):** a Commit window must never be left open behind a failed step, because its main button,
and Enter, commit and push. `sp-commit.ps1` (Get-CommitButton) and `sp-merge.ps1` (Commit-Window) handle everything
from the window's arrival to the button press as one: the window's name read, the Sign In look (`sp-commit.ps1`), the
change counts, the message (`ui.ps1` Set-CommitMessage: the message box as a text box, or the window's one enabled
text box when the ids are missing), the button lookup, a combine's Rebase or Merge option, and Commit locally's arrow
and menu (Find-CommitLocally). Any failure there, a UI Automation timeout included, goes to `ui.ps1`
Close-CommitUnpressed, which presses Cancel and looks again for up to 5 s. The step says "Studio Pro's Commit was
cancelled before its button was pressed: nothing was committed" only when Cancel was found and pressed without error
and no Commit, Committing or Pushing window is seen afterwards; otherwise "Studio Pro's Commit window may be still open:
close it with Cancel, never Commit and Push" (which vc-pass reads as unsettled). The refusals that already dealt with
their window (the Sign In box, an Error box, SPB-050's Warning answered No) go through as before. A press of the button
itself that fails says the commit may still go through and the window may be still open. `sp-commit.ps1` also gains
the missing-ids fallback `sp-merge.ps1` already had (before, it pressed nothing and left the window open on an 11.12.6
with no ids). Not covered: `Expect` / `Wait-Dialog` while the window is still arriving (as before).
Proven on a stand-in window (`test/commit-window-left-open.test.mjs`), not on
a real Studio Pro. **Lesson for one-off scripts:** look up the Commit window's message box by type as well as id,
and cancel the window in a `catch`, not only in the paths you expect.

## The version-control sign-in on 11.12.2, 11.15.0 and 11.17.0 (SPB-203, SPB-242, SPB-243, 2026-12-18)

studio-box-2, proof copies with a local bare remote (`file://`), the shipped 2.39.0 scripts, a Windows user whose only
saved version-control sign-in was made in 11.12.6. Evidence: `planning/reviews/SPB-203-evidence/` (`summary.txt`,
`<version>-run.txt`, screenshots).

| What | Result |
|---|---|
| **The sign-in is kept per Studio Pro version** | The 11.12.6 sign-in (SPB-201) didn't carry over: 11.12.2 and 11.17.0 asked at every version-control step (commit, pull, push), and their git logs never recorded a sign-in. Sign in once in **each** version Josh uses, with "Keep me signed in". |
| 11.15.0, `file://` remote | Asked for nothing: commit, pull (commit locally, then rebase) and push all went through. |
| **A Sign In box INSIDE another window** (11.12.2, a pull with work on both sides) | The box opened inside Studio Pro's Rebase window: in UI Automation its parent is Rebase, not the main window. Before SPB-242 `ui.ps1` Get-Dialogs looked only at Studio Pro's top-level windows and its main window's own children, so `sp-merge.ps1` Finish-Combine never saw the box, waited its full 300 s and failed "the rebase didn't finish in time". **Since SPB-242** Get-Dialogs also lists the windows each dialog owns (`uia.ps1` Get-InnerWindows: a dialog's direct Window children whose owner in Windows, `GetWindow GW_OWNER`, is that dialog, down to 4 levels; never a dialog's or the main window's whole tree, so a Window-typed pane or child form inside a dialog isn't listed as one; a direct child named "Sign In" is taken whatever its owner, so a box shown as a child window is still found; each of those looks is one try and waits at most 5 s for a Studio Pro that isn't responding). On a stand-in dialog with 3000 elements a look takes about 40 ms, where a whole-tree search of the dialog took about 1.5 s. If the look inside a dialog times out, Get-Dialogs returns the dialogs it found without it (as before SPB-242) rather than failing; the read-only probe instead calls the whole look failed, never "no box", so every caller (Finish-Combine, the pull's wait, Close-AfterSignIn, Wait-CommitClosed, Expect) sees a box opened inside Rebase, Pull or Commit; the read-only look before an 11.17 commit (`lib/sign-in-box.ps1`) does the same. Such a rebase or pull now ends in about 18 s in `sp-merge.ps1` (the box cancelled at once, then the 15 s close-out), plus `vc.mjs`'s own wait for git of at least 10 s (SPB-243): about 30 s in all, with the sign-in message, the Rebase window named as left open. Proven on a stand-in (`test/nested-sign-in.test.mjs`: a WPF Sign In box owned by a Rebase window owned by a main window, the same tree 11.12.2 showed); not re-run on a real 11.12.2. A dialog that closes between the two looks is skipped, not read as Studio Pro going away. Assumes Studio Pro's box is a window owned by the dialog it shows in (as the 11.12.2 UI tree suggests: UI Automation lists owned windows under their owner); not re-checked on a real 11.12.2. |
| **A cancelled box doesn't stop the step** (11.12.2 and 11.17.0, `file://` remote) | Cancelling the Sign In box once a step was under way did not stop it: on 11.12.2 the push reached the bare remote (its `main` and `mx_metadata` notes moved), the clean pull moved HEAD to the server's commit, and the rebase ran on to "Rebase complete"; on 11.17.0 the clean pull landed, and a `vc_commit` and a `vc_push` held behind the box landed once the box (twice: a second one opened after the first cancel) was cancelled. Only 11.12.2's commit, whose box came during "Check working copy", before its Commit window, made nothing. The 2.39.0 scripts reported each of these as failed. **Since SPB-243** `vc.mjs`, when `sp-merge.ps1` fails on the box (push, pull, its rebase or merge, a commit, the commit a pull makes first), waits for git to stop changing (10 s with no change and no rebase or merge open, about 60 s at most, plus one git read: up to about 90 s more with a slow server; Studio Pro isn't touched meanwhile), looks again (read-only, `lib/sign-in-box.ps1`) at the windows Studio Pro has open,, then reads HEAD and the server's branch (`ls-remote`, the server itself) against what they were before the step (`lib/after-sign-in.mjs`), and says what happened: "PUSHED / PULLED / COMMITTED (AND PUSHED) after the sign-in box was cancelled" with the before and after commits (exit 0, not a failure); the same with "But Studio Pro's <window> ... Josh closes it in Studio Pro before the next version-control step" when a window is open in Studio Pro after the wait (the push's Information box, a pull's Rebase complete; the look after the wait decides, so a window that opened during it counts, and a look that fails counts as one open; exit 1, so the next step waits for it); a commit counts as made only when it is a new commit the server didn't have, on top of what was here (unless combined), with the files that were changed no longer changed (a pull's fast-forward, or older commits combined and pushed, is not a commit: not sure); a commit made but not pushed as that (never commit again, push it, pull first if the server is ahead); "nothing was pushed / pulled / committed" only when the box came before the step began; when the step had started (or a window of it was still open) and git shows nothing yet, "nothing has been ... yet ... Studio Pro may still finish it: never run it again"; anything else (git still changing or a rebase or merge open at 60 s, HEAD off the branch, the server not readable, a combining pull without the local work on top) as not sure (read git log again, tell Josh). The branch is read from its own ref, not HEAD; git calls have a 15 s limit and can't prompt. Windows the step left open (Information, Rebase complete) are still named, and every answer says to sign in once in that Studio Pro version with "Keep me signed in". A pull's combine that landed is not finished in Studio Pro (its Rebase complete is left for Josh, never pressed). Proven with temp checkouts and a local bare remote, Studio Pro's carrying on played by a git process a moment later (`test/after-sign-in.test.mjs`); `vc.mjs`'s wiring is checked in its source, not run against a real Studio Pro. Over the connection (11.17.0, 11.17.1, 11.18.0) a box that comes up during `vc_commit` or `vc_push` is cancelled too, by `lib/decline-sign-in.ps1` (SPB-306), and git is read after. Not covered: `commit.mjs` / `sp-commit.ps1` (hands-off runs park on the box). A real Team Server with no sign-in wasn't tried: there a cancel may well stop the step, which the same git read then reports as nothing done. |

## A commit-and-combine that stops short on 11.12.6 (SPB-294, 2026-12-23)

The test app with a local bare remote and no saved sign-in (boxes declined). Evidence: `planning/reviews/spb-256-evidence/clash/`,
`planning/reviews/spb-294-evidence/`.

| What Studio Pro does | What the suite does since SPB-294 |
|---|---|
| Every 10th commit it cleans its git store (`mendix.commits-since-gc` in the checkout's git config; "Repository is being optimized"). **"Push without testing" pressed while that runs closes "Rebase complete" and pushes nothing**, with no message (3 of 4 tries with the counter at 9 on 12-23; 2 of 8 later ones). | Five looks (about 4 s) with no window but those open before the press, and the server without the work: it presses Version Control > Push, Studio Pro's own (never forced; its log shows `git push origin refs/heads/<branch>:refs/heads/<branch>` and the notes), only on the branch the step began on and only when that branch holds everything the server has. It keeps asking the server while it waits, so a push that lands late or without its box counts as pushed (also with a newer push on top). "Combined here, not pushed" is only said when the server says so; if it can't be asked (git gives up after 60 s without a byte; asked twice), "couldn't be told". `vc.mjs` then decides from git, never from this step's word (`lib/commit-outcome.mjs`). |
| A push the server didn't take (SPB-299; a folder remote with a lock on the branch). **11.12.6**, after Commit and Push: "Warning: Your local changes have been committed successfully, but they could not be sent to the remote repository." **11.17.0**, `vc_push`: "Error: Your changes could not be sent to the remote repository.", and the call only times out. The one button is Close in both. The commit is made; while the box is open Studio Pro can't be closed. | `commit.mjs` closes it and says the push didn't go; run again, it pushes that commit. `vc.mjs` doesn't answer it yet. |
| "Warning: The commit has been made, but updating the app has failed. You can retry ... 'Pull' or 'Update'" (OK only), in place of the Rebase window. Cause not found: its logs show no failed git command. | Closes it; "NOT-COMBINED": pull, then push. |
| "Error: An error occurred while communicating with the debugger. Error message: An error occurred while processing the response from the Debugger." (Copy details / Details >> / Close), as the app stops (11.12.9, 11.17.0 and 11.18.0, now and then) | Close. The app had stopped all the same; the box only holds Studio Pro open. `run-app.ps1` and every close (`close-app.ps1`, `commit.mjs`, `revive.mjs`) press it, by its title and whole text only, and say so; `revive.mjs --no-force` presses nothing and only names it (SPB-325, tried on stand-in windows). Any other Error box is left and named. |
| "Question: The following documents contain unsaved changes. Do you want to save these changes and continue?" (Save and continue / Cancel), in place of the Commit window (handled the same during the combine and a push; not seen there). | Cancel, never Save and continue; "UNSAVED" names the documents and gives the save command. **A run raises it too** (11.17.0, 2026-12-25): a microflow open in a tab was changed through the model service, and `mendix_app` run then timed out and built nothing until it was answered. `app-run.mjs` and `run-app.ps1` therefore answer it Save and continue (`run-question.ps1`). **What is unsaved then** (SPB-301; 11.12.6, 11.15.0 and 11.17.0): nothing, on disk it is all there. The model service's change is in its unit file within a second, also after Studio Pro is closed and its question answered Discard; Studio Pro only goes on taking the open document for unsaved, and asks at every commit, run and close. File > Save All stays greyed out (always when the tab wasn't shown since the app opened), and Ctrl+S does nothing then. What clears it: Save and continue, or an update of the same document over the connection. `save-app.ps1 -ForCommit` raises the commit's question itself, answers it Save and continue, checks that the `.mpr` changed, and cancels the commit. A commit asks this at once, before its sign-in box and before its errors Warning, which comes last (11.12.6, 11.15.0 and 11.17.0) (plain `save-app.ps1` leaves it); `close-app.ps1` answers Save. The unit file's bytes stay the same, only the `.mpr` changes. 11.12.2 does the same (one probe). On 11.17.0 the question also holds `vc_commit`, which times out after 30 s with nothing committed: `lib/vc-connection.mjs` answers it Cancel and says UNSAVED. **Since SPB-328** `model.mjs` notes what it changes, and before a commit over the connection the question is raised and answered first (`save-app.ps1 -ForCommit -Changed`): Save and continue when it names those documents only, else Cancel and no commit. **Opening the Commit window changes a file too** (11.12.2, 11.12.6, 11.15.0 and 11.18.0): Studio Pro adds the ignore lines it misses to the app's `.gitignore`, `/<app>.mpr.bak` and `/<app>.mpr.lock` among them (11.18.0: `/maia/attachments/` too; an older file can get 20), also when the commit is then cancelled. `save-app.ps1 -ForCommit` cuts them off again (two hands-off runs had pushed them with the ticket). On a branch that isn't on the server Commit stayed greyed out (11.12.6). |
| Its abort is git's `rebase --abort`, which fails when another git process holds `.git/index.lock`. **It says nothing:** the Rebase window goes away after about 5 s, the rebase stays open, and a bar across the main window reads "Rebasing 1/1: Conflicts detected ..." with an **Abort Rebase** button. | Still open for 5 s with none of the combine's windows, and the main window usable: presses Abort Rebase and confirms again, three times at most; then says it is still open. |
| Git 2.56.1, not Studio Pro: `http.lowSpeedLimit=1` with `http.lowSpeedTime` ends a server that takes the connection and never answers ("Operation too slow", at 15.4 s with 15). A `git fetch` killed half way can leave `refs/remotes/origin/<branch>.lock` or `objects/maintenance.lock`, and then every later fetch fails. | The suite's own fetches let git give up by itself, start no clean-up (`maintenance.auto=false`, `gc.auto=0`), and are killed only after 10 minutes (5 in `sp-merge.ps1`). A lock that stops one is named, never deleted. |

## Private constant values live outside the model (SPB-125, 2026-12-21)

studio-box-2, Studio Pro 11.17.0 on `spb-072-proof` (and the 11.12.2 entries of the same file). A configuration's
override of a constant as **Private** is a `Settings$PrivateValue` in the model with no value field; the value is in
`%LOCALAPPDATA%\Mendix\Settings.sqlite`, the `ModelerSettings` row of the Studio Pro version, JSON
`ProjectSpecificSettings[<.mpr path>].Secrets["StudioPro.Settings.<configuration name>.ConstantValue.<Module.Constant>"]`,
the value's UTF-8 bytes under Windows DPAPI for the current user with Studio Pro's fixed additional entropy, the three
bytes `4D 58 0D` (`Mendix.Modeler.Utility.Windows.dll` DataProtector, the same in 11.12.2, 11.12.6, 11.15.0 and
11.17.0; without it Unprotect says "The data is invalid"; a blob from another machine says "Key not valid for use in
specified state"). **Studio Pro writes an entered value only when it closes**: a value entered through App Settings
(private-value.ps1) on 11.17.0 was in Studio Pro's own check at once, but Settings.sqlite didn't change on entry or on
the model's save, only at the normal close, so a check reading the file sees it after a close and reopen. The same entry's `ActiveConfigurationID` is the configuration Studio Pro runs
and checks (empty: assumed to be its first one, which is only proven with one configuration). Studio Pro keys the entry by the spelling of the path it was opened with, so one app
can have two entries (`C:\…\App.mpr` and `C:/…/App.mpr`; open-app.ps1 opens by the forward-slash one). A private constant
with no value there, or one that doesn't decrypt for this Windows user, is error CE7159 ("The active configuration contains
private constant values that require a value to be entered") in Studio Pro's own check (11.17 `check-errors`, 11.15
`ped_check_errors`), which `mx check` and `check-all.mjs` don't report, and Studio Pro's commit then refuses with "the app
has errors" (SPB-050). On box 2 both values were stored under the backslash entry but had been made on another machine
(the Settings.sqlite came with the box's copy), so neither decrypted and 11.17.0 listed both constants. After a dummy
value was entered for `Core.CONST_TestAccountPassword` and Studio Pro closed and reopened, Studio Pro listed only
`UnitTesting.RemoteApiPassword`, and `lib/private-constants.mjs` (read-only, values never shown) read the first as
present and the second as missing: the same. (Studio Pro's first `check-errors` right after a reopen can answer "No
problems found" before its checker has run; ask again.) Where Studio Pro's commit refuses over errors (its Commit window: `vc.mjs` commit and pull,
`commit.mjs --via studio-pro`), the suite refuses on it before anything is done. Its commit over the connection goes through over it (seen on
11.15.0 to 11.18.0, SPB-300), so there the constants are named as notes. **Not proven, so notes only:** which configuration Studio Pro uses with none recorded
in an app with more than one; and whether Studio Pro reads a value stored only under another spelling of the path. When
the spelling Studio Pro has open is known and has an entry, only that entry is judged; a value only under another
spelling, the open spelling with no entry yet, a stale active configuration, values whose readability couldn't be
tested, and spellings that disagree on the active configuration are notes.
Evidence: `planning/reviews/SPB-125-evidence/`.

## Import and export mappings (SPB-029, 2026-11-16)

| What | 11.12.6 | 11.12.2 | 11.15.0 |
|---|---|---|---|
| MCP create a mapping | refused: "cannot be created" | not tried | refused: "cannot be created" |
| MCP read a mapping | refused: "Unknown document type" | refused: "Unknown document type" | refused: "Unknown document type" |
| `json.mjs mapping` (entities over the model service, both mappings), read back, on disk | works | works | works |
| A second call (`--export` after `--import`) reuses the first call's entities | works | not tried | works |
| `mx check` on a full copy holding the good mappings | 0 errors | 5, all SPB-015 leftovers; none about the mappings | 0 errors |
| Studio Pro's own check on a mapping | "No errors found" on broken variants; "Could not find" for a missing one | not tried | "No errors found" on broken variants and on a mapping that doesn't exist |

**Studio Pro's own check can't judge mappings: use `mx check`.** Four deliberately broken variants (`planning/tools/probe-json-mapping-rules.mjs`)
all passed Studio Pro's check on both versions tried. `mx check` caught every one, the same way on 11.12.6 and 11.15.0:

| Broken how | `mx check` |
|---|---|
| an export item with object handling `Create` | crashes the check: "Export Object Mappings cannot have ObjectHandling set to 'Create'" (it hides every other error until removed) |
| a single nested object's association owned by the child, in an export | CE0295 "Association ... is not allowed" |
| an export without the list level | CE5015 "... There is no child mapping matching schema element" |
| an import with an unmapped list level | CE0061 "No entity selected" and CE0272 "Some schema elements have no mapping defined" |

Studio Pro 11.12.6 exited by itself shortly after the broken import variant was written through the model service (no
crash record). The command writes only trees it built itself, but anything writing mappings by hand should save first.
Evidence: `planning/reviews/spb-029-evidence/` (`*-rules.json`, `*-rules-mx-check*.txt`, `*-command.json`, `*-mx-check.txt`).

## JSON structures on three versions (SPB-027, 2026-11-16)

Probe: `scripts/probe-json-structures.mjs <port> --app <name> --dir <app folder> [--keep | --clean]`, over MCP
and Studio Pro's model service (`/model/units`, `/model/query`; the app must be opened with a `modelPort`).
Samples: S1 `{"orderNumber":"A-100","lines":[{"sku":"X1","quantity":2}]}` for creates; S2 adds `"placed"` (a
date-time) and `"total":12.5` for the snippet change and the model-service create. Evidence:
`planning/reviews/spb-027-evidence/` (README names the files).

| What | 11.12.6 (throwaway) | 11.12.2 (tt-proof) | 11.15.0 (ameristar-proof) |
|---|---|---|---|
| MCP create with `jsonSnippet` (S1) | refused: "Document type 'JsonStructures$JsonStructure' cannot be created" | refused (same) | works; Studio Pro builds the tree |
| MCP change `jsonSnippet` (S1 → S2) | refused: "not supported" | refused (same) | works; tree rebuilt to S2 |
| MCP `add` of a tree on `/elements` | refused (create refused first) | refused (same) | refused: "Property 'elements' is not an array" |
| MCP create with a constructor tree whose names differ from what S1 gives | refused | refused | accepted, constructor tree dropped: the read-back is S1's derived tree, not the given names |
| MCP read of an existing structure | **refused**: "Unknown document type 'JsonStructures$JsonStructure'" (even one the model service made) | refused (same) | the name and snippet only, **never the tree** |
| Model service create (S2, full tree in Studio Pro's shape, fresh `$ID` on every element) | works | works | works |
| Model service read of the tree | works | works | works |
| Tree read back equals the probe's generated tree | yes, but a round trip only (the probe wrote it) | yes, round trip only | yes, for MCP-built trees too (S1 and S2): the only proof the generator matches Studio Pro's own derivation. That 11.12 would derive the same shape is assumed |
| `ped_check_errors` per structure | "No errors found", **not a real check**: the same server calls the type unknown; trust `mx check` | same | No errors found |
| Unit file on disk straight after the write (no Ctrl+S) | yes | yes | yes |
| `mx check` on a full copy holding the structure | 0 errors | 5: four CE0007 on SPB-015's `ZZ_AccessRules.ZZ_Item`, one CE0066 "entity access out of date" on `Main`'s domain model (likely the same leftovers); none about JSON | 0 errors |

Studio Pro's tree (11.15.0's own derivation): root `Object`, path `(Object)`, exposed name `Root`, min 1 max 1; each
field `Value` with path `(Object)|field`, PascalCase exposed name, min 0 max 1, nillable, `maxLength` 0 for strings and
-1 otherwise, `originalValue` the JSON literal (strings quoted; date-times as `"2026-01-01T10:00:00.0000000Z"`); an array
is `Array` (`Lines`) holding one `Object` item with max -1 and a singular exposed name (`Line`). Types seen: String,
Integer, Decimal, DateTime. The probe's `el`/`val`/`lines` helpers build exactly this.

So on 11.12.x MCP can neither create, read, change nor check a JSON structure: every JSON step goes through the
model service, and `mx check` is the error check.

**The suite's route (SPB-028):** `json.mjs` builds the tree itself (`json-tree.mjs`; equal to 11.15's own on 28
samples and 97 list names) and creates, changes and reads it through the model service. Proven live on all three
versions, each with `mx check` on a full copy holding the structure: `planning/reviews/spb-028-evidence/`.

A model-service `DELETE` of a whole module once never replied on 11.15.0 (the module was deleted, but Studio Pro's
MCP and model service stopped answering until Studio Pro was restarted). Delete documents one at a time, and put a
time limit on any model-service call.

On 11.12.2 a module MCP has just created can take a moment to appear in the model service; look it up again.

## Access rule writes on three versions (SPB-015, 2026-11-16)

`scripts/probe-access-rules.mjs <port> [--module M] [--entity E] [--roles A,B]` on three copies:
11.12.6 the throwaway (port 7796; module security unreachable, so the entity went in
`MyFirstModule` with its only role `MyFirstModule.User`), 11.12.2 the Titan Time proof copy
`tt-proof` (port 7782; module roles can't be created, so `Main.ZZ_AccessItem` with
`Main.Consultant` and `Main.ProjectManager`), and 11.15.0 an Ameristar Orion X proof copy
(port 7790; its own `ZZ_AccessRules` module and two new roles). Each attempt reads every rule and
every member before and after, runs the error check, and compares the whole entity with what the
one change should give. Raw output: `planning/reviews/spb-015-evidence/`.

Outcome words: **works** = read back as intended, every other rule and member unchanged, error
check clean; **refused** = the call returned an error and nothing changed; **partial** = the call
reported an error but part of it landed.

| Operation (call on `DomainModels$DomainModel`) | 11.12.6 | 11.12.2 | 11.15.0 |
|---|---|---|---|
| Add a rule: own `add` on `/entities/N/accessRules` | works | works | works |
| Remove a rule: `remove` on `/entities/N/accessRules` | works | **refused**: `Element of type 'DomainModels$AccessRule' cannot be removed` | works |
| `set` `/entities/N/accessRules/R/xPathConstraint` | works | works | works |
| `set` `.../allowCreate` | works | works | works |
| `set` `.../allowDelete` | works | works | works |
| `set` `.../moduleRoles` | refused (all versions: `Property 'moduleRoles' is an array. Use 'add' or 'remove'`) | refused | refused |
| `moduleRoles` by array op: `remove` index / `add` a qualified role name | works (only one role exists there: its only role removed, then re-added; removing one of two roles and adding a *different* role were not exercised) | works | works |
| `set` `.../defaultMemberAccessRights` | works | **refused**: `Cannot set element-valued property ... it already has a non-null value` | works |
| `set` `.../memberAccesses/M/accessRights` (one member) | works | **refused** (same message) | works |
| Member by `remove` + `add` at the same index in one call | no effect (both reported done, the member reads back unchanged; likely the tool's same-path reorder applying the add first and then removing it) | **partial**: `Element of type 'DomainModels$MemberAccess' cannot be removed`, but the `add` landed: a **duplicate** member entry and "Entity access is out of date" | no effect (as 11.12.6) |

Notes:

- The earlier "removing a rule was accepted but did not take effect on 11.12.2" was not
  reproduced: on 11.12.2 the removal is now an explicit refusal that changes nothing.
- On 11.12.2 a refused update can still have landed in part when the call holds several
  operations (`Applying operations partially succeeded (1 of 2)`). Send one operation per call
  for access rules, and read back after every call.
- An entity's rules only accept its own module's roles. Rules with another module's roles are
  accepted, then fail the error check with "Please re-select module roles" (11.12.2, run 2).
- The 11.12.2 remove-rule refusal ran last, on an entity whose rule R1 already held the
  duplicate member entry from the partial remove + re-add. The refusal message names the element
  type, not the entity's state, so it is taken as general, but it was not repeated on a clean entity.
- Removing the last role from a rule (11.12.6) checked clean; the rule then applies to no one.
  **On 11.12.2 it is an error** a short while after the write: "No module role(s) selected" (SPB-032).

### Changing a rule on 11.12.2 without changing it in place (SPB-032, 2026-11-16)

On `tt-proof` (11.12.2, port 7782), `Main.Assignment`'s existing rules. Raw output:
`planning/reviews/spb-032-evidence/`.

| Attempt | Result |
|---|---|
| `set` a member's `accessRights` to `null`, then to the new value | **refused**: `Cannot change property 'generalization': Property 'generalization' only allows new or detached elements as values`, then the usual non-null refusal |
| `set` the whole `memberAccesses/M` entry | **refused**: `It is only allowed to update elements (nodes that have $ID and $Type)` |
| `set` `accessRights` to an object value | **refused** (the non-null message) |
| Add a corrected copy, then take the role off the old rule | accepted and read back, but the role-less rule fails the error check ("No module role(s) selected") once Studio Pro catches up; an immediate check said clean |
| `set` the old rule's `xPathConstraint` to `[false()]` (role kept), plus the corrected copy | **works**: error check clean right after and 2.5 minutes later; `access-rules.mjs` plan, the calls it printed, then `check` exit 0 on the `Main.Anonymous` rule |

So on 11.12.2 the helper retires a rule (XPath `[false()]`) instead of changing or removing it;
the retired rule stays and grants nothing until Josh deletes it. Every access change on 11.12.2 is
now a Claude step. Neither the same-session nor the existing rules could be changed in place: the
SPB-015 refusals were on rules that run had itself created minutes before.
- **Hand Josh these on 11.12.2** (Titan Time, WebCoQuote, DataConnect, Purchasing), since the
  connection refuses them: *remove a rule* — Studio Pro, the module's Domain model, double-click
  the entity, Access rules tab, select the rule (named by its roles and XPath), Delete;
  *change one member's rights* or *the default rights for new members* — the same tab, open
  the rule (Edit), set the member's column (None / Read / Read, Write) or "Default rights for
  new members", OK. Adding a rule, a rule's XPath, create/delete rights and its roles stay MCP steps
  on 11.12.2, 11.12.6 and 11.15.0. On a version the suite isn't proven on, every access-rule change
  is a Studio Pro step for Josh (`access-rules.mjs`, `security.md`).
- **First-rule member list (SPB-017):** the association read shape (`parent`/`child` as
  `$id(/entities/N)`) is proven on 11.12.6. Not proven: the generalization read field (the helper
  refuses any it can't interpret) and owner-`Both` associations in another module's
  `crossAssociations` where the entity is the child (not found; add those members by hand).
- Clean-up the connection can't do (no delete): throwaway `ZZ_AccessRules` (empty module),
  `MyFirstModule.ZZ_AccessItem`, `ZZ_AccessItemGroup` (+ association), `ZZ_AccessItem2`,
  `ZZ_AccessItem2Group` (+ association), `MyFirstModule.ZZ_FirstRule`, `ZZ_FirstRuleGroup`
  (+ association; SPB-017 live run, no rules left), `Main.ZZ_AccessItem`, `Main.ZZ_AccessItemGroup`
  (+ association); tt-proof `ZZ_AccessRules` module (with `ZZ_Item`, `ZZ_ItemGroup`, their
  association and 4 rules), `Main.ZZ_AccessItem`,
  `Main.ZZ_AccessItemGroup` (+ association); the 11.15 copy is a throwaway folder
  (`C:\Users\Josh\Mendix\spb-015-proof`) and can be deleted whole.

## Studio Pro 11.12.6 — Brookfield Timesheet ISV, 2026-10-27

Run with `probe-writes.mjs` / `probe-readonly.mjs` (both written for 11.15's argument shapes, so
several probes failed on input validation) and then by hand. Module `ZZ_ConnTest`.

### Tools

17 tools, the 11.12.2 set: `glob`, `install_marketplace_module`, `list_modules`,
`ped_check_errors`, `ped_create_document`, `ped_create_module`, `ped_find_document`,
`ped_get_schema`, `ped_list_folder`, `ped_read_document`, `ped_update_document`, `pg_patch_page`,
`pg_read_page`, `read_file`, `read_skill`, `search_mendix_knowledge_base`, `write_file`.
**No `execute_handler` / `query_handlers`**, so no `mendix_app` run/stop/status and no `vc_*`:
Claude cannot run the app on 11.12.6; Josh presses F5 (or runs it from Studio Pro).

Argument shapes differ from 11.15: `ped_check_errors` takes `documents: [{documentType,
documentName}]` (no `filters`); `ped_read_document` has no `depth`; `ped_get_schema` has no
`kind`. The probe scripts need these shapes before they run cleanly on 11.12.x.

`ped_check_errors` on 11.12.6 (SPB Starter, 2026-11-05): `documents` is required, so
`filters` and `{}` are input errors and there is no whole-module or whole-app check; name every
document (a domain model as `{documentType: "DomainModels$DomainModel", documentName: "<Module>"}`).
`documents: []` answers `No errors found.` having checked nothing. A name that doesn't exist answers
`Could not find '<name>'`, not `No errors found.`
A document with errors answers with no Check ID (2026-11-18, throwaway, SPB-041): `'<Module.Doc>': - The selected
microflow 'X' no longer exists. (at locations: /objectCollection/objects/2)`, one `- ` item per error. `check-all.mjs`
reads that as ERRORS (before 2.15.0 it said UNKNOWN).

### Results

| What | Result |
|---|---|
| **Project security, module security, project settings** | **Not reachable.** `ped_read_document` → `Unknown document type` for `Security$ProjectSecurity`, `Security$ModuleSecurity`, `Settings$ProjectSettings`; `ped_update_document` on module security → `Document type Security$ModuleSecurity is not supported`. Schemas are served, the documents are not. Security level, strict mode, demo users, admin name, password policy, user roles, module roles, time zones and the after-start-up flow are all out of the connection's reach on 11.12.6; most have a model-service route instead (`autonomous/reference/tools.md`; user roles' module roles: the SPB-019 row below). |
| **Reading project security's user roles another way** (SPB-136, 2026-12-18, throwaway on studio-box-2) | The connection: `Unknown document type` with no path, with `/userRoles` and with a document name; no other tool reads it. **The model service: works** (`GET /model/units?documentType=Security$ProjectSecurity`, then the unit by id; about 1 s, the live model). **The checkout on disk: works** (the one `Security$ProjectSecurity` `.mxunit` under `mprcontents`, keys `UserRoles`/`Name`/`ModuleRoles`; under 1 s, the last save). **mx 11.12.6:** `dump-mpr --unit-type Security$ProjectSecurity` works, open or closed (27-35 s, the file); `export-security-overview` refuses below Production security ("Security can only be exported for project that have their security level set to 'Production'"). `ds-smoke.mjs` uses the model service, else the disk (scripts.md). Evidence: `planning/reviews/SPB-136-evidence/`. |
| **Module roles on a user role, model service** (SPB-019, 2026-11-16) | **Works on 11.12.6, 11.12.2 and 11.15.0** through Studio Pro's model service, not the connection: `setProperty` of `moduleRoles` on the `Security$UserRole` element inside `Security$ProjectSecurity`. Add and remove on a new user role and on one the app already had each read back exactly, with every other user role unchanged; deleting the probe role (`removeElement`) left the user roles exactly as before. On 11.12.6 `mx check` was identical with and without an added role. Evidence: `planning/reviews/spb-019-evidence/`. Command: `security.mjs user-role-modules` (`security.md`). |
| Navigation document | Readable (`profiles`: Responsive). Writing untested. |
| Access rules | Add with its own `add` on `/entities/<i>/accessRules` works, reads back with `defaultMemberAccessRights: "None"` as sent; remove works. A rule inside a new entity's `add` value is silently dropped (as 11.15). Rules need module roles, which only Josh can create. |
| Create a module | Works. |
| **Going silent after module creations on a new app** (2026-11-04) | Seen twice (SPB Starter 2026-10-28, SPB Agentic Proof 2026-11-03): on a brand-new app's first session, right after its third `ped_create_module` (the theme module), the next call and every one after it timed out. The window couldn't be read and only closing Studio Pro helped. The modules were on disk. Studio Pro's log has nothing at that moment. **Not reproducible on purpose**: about 60 creations on the throwaway and on a fresh `mx create-project` app all answered, one at a time, two at once, with the proof's exact names, with and without `--enable-automation-mode`, and replayed through Claude Code with suite 1.0.0's hooks. The defence: create modules one at a time and run `open-studio-pro/scripts/revive.mjs` after each. It answers `answering` at once when Studio Pro is fine, and otherwise (after 3 tries, and only if the app could be reopened) closes that one Studio Pro and reopens the app on the same port, in about 2 to 3 minutes, with the modules intact. It force-stops it only when it doesn't answer (its main window took no message for 60 s) or its windows have all gone; one that answers is left open, what holds it is named, nothing is reopened, and it exits 1 (SPB-303). A running Claude Code session's connection picks the reopened Studio Pro up by itself, with no `/mcp`. |
| Create a constant | Works (`Constants$Constant`), checks clean. |
| Create a microflow | Works with `returnType: {type: "Void"}` (an object; a plain string is refused) and `relativeMiddlePoint`. |
| **`documentContent` on every create** (SPB-089, 2026-12-10, throwaway) | **Required** for every document in `ped_create_document`'s `documents` array: its input schema lists `documentType`, `moduleName`, `documentName` and `documentContent` as required, so send it for every document, shaped by `ped_get_schema`. (No create without it was captured, so its refusal isn't recorded here.) |
| **Enumeration value captions** (SPB-089, 2026-12-10, throwaway) | A **plain string**: `{"$Type": "Enumerations$EnumerationValue", "name": "One", "caption": "One"}` is made. A `Texts$Text` object is refused: `ERROR: '<Module.Enum>': Validation errors in form {path: message}: {"/values/0/caption":"Expected string, got object"}` (not flagged an error; read the text, as for any refused create). Evidence: `planning/reviews/SPB-089-evidence/`. |
| **Does a write save itself?** | **Yes.** No Ctrl+S: the `.mpr` timestamp and the newest unit moved to the write time and 4 new unit files appeared. Disk matches the model after a write. |
| Snippet / layout create | Refused (`cannot be created`). `find` → unknown type. |
| Nanoflows, scheduled events | Unknown document types. |
| **`ped_check_errors` by type** (SPB-040, 2026-11-17) | Checks a **nanoflow**, an enumeration and a constant by name (`documents: [{documentType: "Microflows$Nanoflow", …}]`), though `find` and `read` refuse nanoflows. A **snippet** is refused: "No API registered for unit type 'Pages$Snippet'". For a snippet or the app settings, run `mx check "<app>.mpr"` instead. It works while Studio Pro has the app open, takes ~8 s, and sees a model-service write ~6 s after it. |
| Java actions | `find` knows the type (create untested; refused on 11.15). |
| Studio Pro skills | Over `read_skill` (16 core skills, incl. `domain-model-common`), not `/skills/` files. |
| `/version-control/*` | Not served (roots: `/jsactions`, `/theme`, `/themesource`, `/pagegen/*`). Use `git -C <checkout> status` instead. |
| Port | Bound 7795 (Preferences said 7791). |
| **Data grid 2 styling** (2026-11-03, SPB throwaway, `probe-grid-styling.mjs 7796 ZZ_SPB105.Item_Overview`) | WRITE: a design property outside the grid sticks (`option:Size: Small` on a button); inside a column's content it is dropped silently (`patched successfully`, reads back `{}`). STRIP (2026-11-03, `option:Weight: Bold` set by hand in Studio Pro on a text in a column's content): one unrelated widget added outside the grid, and it read back `{}`: **STRIPPED**. |
| Who serves the port | Windows' HTTP listener holds it (`netstat` names pid 4); `netsh http show servicestate view=requestq` names the Studio Pro process, which matches the `.mpr.lock` pid. `which-app.mjs` relies on this. |
| A page as read | Text is `{ $Type: Pages$ClientTemplate, "t:template": { translations: [{ text }] } }`; design properties are `"option:<Name>": value`, `"toggle:<Name>": bool`, `"compound:Spacing": { "option:margin-top": … }`. An unprefixed name (`"Item gap"`) is ignored on write. |
| Root replace from a page read | Byte-identical read-back after a three-write change was reverted from the before-record (`page-guard.mjs revert`). |
| **Which writes strip grid column styling** (2026-11-05, `ZZ_SPB105.Item_Overview`, `Weight: Bold` on a text in a column's content) | Every `pg_patch_page` strips it: a no-op replace of a design property outside the grid, a narrow text replace outside the grid and its narrow undo, and a whole-page replace as read. Each write regenerates the ids of the grid's whole property tree, so Studio Pro rewrites the grid on any write. Through the model service, the page unit before and after a whole-page replace differs only in that design property; page settings a read doesn't show (documentation, URL, pop-up width, mark as used, canvas width) are kept. So a targeted undo and a root replace keep the same things on 11.12.6. |
| Targeted undo (`page-guard.mjs revert`) | A write changing a text's `{1}`, a field's on-change action and its editability was undone with two narrow replaces (`.../ct:content/parameters/0`, the field); the page unit read back identical through the model service. A narrow replace at `.../ct:content/t:template/translations/0/text` is accepted. |

## Questions left from the version work (SPB-308, 2026-12-27)

Each answered on that version's test app on studio-box-2, read back through the model service, and the app put back. Evidence: `planning/reviews/spb-308-evidence/`.

### Changing a page with `ped_update_document`, 11.12 to 11.16

It works on 11.12.2, 11.12.6, 11.15.0 and 11.16.1, and changes nothing but the value named (every other value of the page compared;
`pageset-*.txt`, `texts-*.txt`; 11.16.1's in `look2-11.16.1.txt`). `mx check` stayed at 0 errors on all four.

| Change | 11.12.2 | 11.12.6 | 11.15.0, 11.16.1 |
|---|---|---|---|
| `/popupWidth`, `/popupResizable`, `/documentation`, `/url`, a role added to `/allowedRoles`, `/appearance/class` | yes | yes | yes |
| A widget's class, inside a Data grid 2's column too | yes | yes | yes |
| Words, at their own path: `/title/translations/0/text`, `<text widget>/content/template/translations/0/text` (which language `0` is, `ped_read_document` answers at `/title/translations/0`: `pages.md`) | yes, the other languages kept | the same | the same |
| `/title` set whole | refused (`it already has a non-null value`) | refused (`No unit specified in operations`) | yes with `{"$Type": "Texts$Text", "text": "…"}`, **but the title's other languages are gone**; with `translations` in it the title is left empty. Use the path above; the suite refuses the whole value first (SPB-318). |
| `/name` | not tried | renames the page | the same |
| Add a text to a content slot | yes, `content` a plain string | the same | yes, `content` a `Pages$ClientTemplate` with `text` |
| Remove a widget | **refused** (`cannot be removed`, a text and a container) | yes | yes |
| Two operations in one call, the second one wrong | not tried | not tried | neither is saved |
| A design property on a text in a Data grid 2's column | refused, in both forms tried | the same | 11.15.0 the same; 11.16.1 not tried |

- **It keeps the design properties inside a Data grid 2; `pg_patch_page` strips them.** On a copy of `Administration.Account_Overview`,
  `ped_update_document` changed the page's documentation and class, and on 11.12.6 to 11.16.1 removed a widget or changed the title, with every design property
  in the grid still there. One `pg_patch_page` of the title on the same page then took `Size` and `Spacing` off the buttons in the column (`actionButton3`, `actionButton4`), on all four.
- **The page guard watches it (SPB-317).** The page is kept before such a write and compared after it, its own settings and its title's languages included, and `role-visibility.mjs check` covers it. Run on
  11.12.6, 11.15.0 and 11.16.1; 11.12.2 not run. The put-back gives every value back but the grid's column styling, which its `pg_patch_page` call strips. It can take two rounds: a page it makes anew (its name was gone) has
  no roles, address, documentation or class, canvas width 800, autofocus off, and up to 11.15 a title in one language. The first run says to run it again with `--over-later-changes`, and that prints
  the calls for them; sent, `check` finds no difference (11.12.6, 11.15.0 and 11.16.1, `live5-*.txt`, `live6-*.txt`). After a button was given another microflow with `ped_update_document`
  and the app was built again, `role-visibility.mjs check` named the button and its roles before and after (11.15.0, `live8-11.15.0.txt`). A page of an imported module can't be changed this way (`Module 'Administration' is not writeable`).
- **What that costs:** on a page 0.7 to 1 s more before the write and 0.8 to 1.1 s after it (medians of 9 on each version, on the test app's page with a Data grid 2 and on a plain one). On any other document
  nothing before it and about 0.1 s after it; no page is read. A `pg_patch_page` up to 11.16, which the suite watched before too, takes 0.4 to 0.6 s more before it and
  0.3 to 0.5 s more after it than it did (medians of 6 on 11.15.0 and 11.16.1, `live9-*.txt`). Evidence: `planning/reviews/spb-317-evidence/`.

### A page title's languages (SPB-318)

Each tried on a copy of `Administration.Account_Overview` with an `en_US` and an `nl_NL` title, read back through the model service (2026-12-28; `planning/reviews/spb-317-evidence/facts-*.txt`).

| Write | 11.12.6, 11.15.0 | 11.16.1 | 11.17.1 | 11.18.0 |
|---|---|---|---|---|
| `pg_patch_page` of anything on the page (a widget's class; the whole page as read) | **`en_US` only** | kept | kept | kept |
| ... `/title`, or the whole page, with a value in `en_US` only | `en_US` only | `en_US` only | `en_US` only | `en_US` only |
| ... with both languages in it | the words become "[object Object]" | both kept | both kept | both kept |
| ... the whole page without a `title` | the words become "undefined" | refused | refused | title emptied |
| ... `/title` a bare text | `en_US` only; a page in `nl_NL` only moves to `en_US` | refused | refused | refused |
| ... `add` at `/title/translations/-` | refused | added | added | added |
| `ped_update_document` `/title` whole | 11.12.6 refuses; 11.15.0 `en_US` only, a page in `nl_NL` only moves to `en_US` | the same as 11.15.0 | no such tool | no such tool |
| ... `add` or `remove` at `/title/translations` | works | works | | |
| A script's `:title (Texts$Text "…")` | no such tool | no such tool | `en_US` only | `en_US` only, `(Text "…")` too |
| A script's `:text` on one translation, or `insert` of one | | | the others kept | the others kept |

Refused by Studio Pro itself on every version: the path `/` with `pg_patch_page`; the path `""` or `/` with `ped_update_document`, `/Title` there, `documentType` `Page` or `Forms$Page`, and `operations` or
`patches` as a JSON string or a single object. `title` without its slash works with `ped_update_document` and is watched like `/title`. `pg_patch_page` accepts `/Title` up to 11.17 and doesn't change the title's words with it; up to 11.15 that call too leaves the title in `en_US` only, as any `pg_patch_page` does.

Tried with the suite's own checks on (`live9-*.txt`): on 11.16.1 the title as read, sent whole with `ped_update_document`, and a whole page from a read older than a new language were refused; on 11.18.0 a
translation given another language by its id was refused, one removed or emptied was named, and `page-guard.mjs revert` put back a swapped language and a deleted page in `nl_NL` only; on 11.15.0 new words
given to a page in `nl_NL` only stayed, in `nl_NL`. A title object sent all the same on 11.15.0, by `add` at `/title` or on a new page, became "[object Object]".

### Convert in an imported (Marketplace) module on 11.18.0

**The module's *Imported module* switch decides it.** (`convert-11.18.0.txt`, `convert-11.18.0-settings.txt`, `module-settings-11.18.0.png`)

| What | Result |
|---|---|
| A new microflow of our own in `FeedbackModule` and in `Administration`, the switch on | No Convert in the menu: Studio Pro treats everything in an imported module as read-only. It isn't about the flow. |
| `fromAppStore` set to false through the model service, then Studio Pro reopened | No change: still no Convert. |
| `importState` of the module's settings set to `Source` through the model service | Refused: `IMPORTED_MODULE_DOCUMENT_MODIFICATION_FORBIDDEN`. |
| ***Imported module* turned off** in `FeedbackModule`'s settings window (its *Settings* row in the App Explorer), OK | `importState` goes from `Imported` to `Source` at once, no reopen. The new flow converted to a nanoflow and back with `convert-flow.mjs`, exit 0 both ways. For the module's own `SUB_Feedback_Sanitize` Convert was offered too; Studio Pro warned of one usage it can't re-point, and nothing was converted (exit 3), as anywhere. |

The switch only makes the module editable: it still counts as a Marketplace module (`fromAppStore` stays true). Updating the module after that wasn't run.

### The connection's extra jobs on 11.15.0 and 11.17.0

Both can follow the rule of every other version, so their looser one is gone from the suite. `reset_translations` cleared 435 Dutch texts on each and saved by itself: it is a change to the app.
(`git status` listed 44 files after it, the test's own changes among them: Dutch added to the languages and a Dutch title.) Through the suite's hooks, a job that only reads (`check_translation_status`) owed nothing; `reset_translations` got its restore point and held the session until a check
of the whole app (`ped_check_errors` with `{}`; `(check-errors)`) came back clean, which it did the second time it was asked (`loose-11.15.0.txt`, `loose-11.17.0.txt`). `batch_translate` wasn't run, so that no text left the machine; the suite counts it the same way.

### A full layout on 11.16.0 and 11.16.1

**Claude can make one, change it and build pages on it; the scaffold protocol isn't needed there.** (`layout-11.16.0.txt`, `layout-11.16.1.txt`, `layout-11.16.0.png`, `layout-11.16.1.png`; the calls, whole: `skills/mendix-layouts/reference/full-layout-11.16.md`.)

| What | Result |
|---|---|
| Create, one `ped_create_document` with `folderPath` | A scroll container with a sidebar (232 px, `toggleMode: "ShrinkContentInitiallyOpen"`), a top bar and a middle; containers with classes, a text, three buttons that call `NAV_` microflows, a navigation tree of the Responsive profile, a sidebar toggle, and two placeholders (`TopbarEnd`, `Main`). Saved as sent, 0 errors from the connection and from `mx check`. |
| Read it back | `ped_read_document` with `Pages$Layout` works (11.15.0 answers `No API registered`). |
| Change it, `ped_update_document` | A region's class, a button added between two others, a caption, a button removed, a third placeholder: each done, still 0 errors, and the page on it unharmed. Design properties aren't settled: `Spacing` was accepted, but sent with no values in it, so it set nothing; an option one (`Size`) as a plain string is refused. |
| A page on it | `ped_create_document` with `layoutCall`, an argument for each placeholder (`Module.Layout.TopbarEnd`, `Module.Layout.Main`): 0 errors; `pg_read_page` shows each placeholder as a slot, `pg_patch_page` writes the page. |
| In the browser, both | The running app shows the sidebar, its buttons, the menu, the top bar and both placeholders' content, with the changed class and caption. |
| Delete it | `ped_delete_document` answers `Error executing tool handler: Session 'mcp-server' not found` on both, with a page. Use `restructure.mjs`. |

Not tried: snippets inside a layout, a phone or tablet layout, and the starter's own layouts.

### The starter's Java steps (Sitting A4 to A6) with 11.16's and later Java actions

**Yes: Claude did all three without Josh on 11.16.1, 11.17.0 and 11.18.0** (SPB-308), **and on 11.16.0, 11.17.1 and a newly made 11.18.0 app** (SPB-316,
`planning/reviews/spb-316-evidence/`; same steps, and the endpoint the third one registers answered 200 with its password and 404 without). Run with the starter's own definitions and code (`JA_GetApplicationRootUrl`, `JA_GetObjectKey`, `JA_TestProof_Register` in `Core`),
in this order (`java-11.16.1.txt`, `java-11.17.0.txt`, `java-11.18.0.txt`; the script: `java.mjs`):

| Step | 11.16.1 | 11.17.0 and 11.18.0 |
|---|---|---|
| The definition: folder, return type, documentation | `ped_create_document` with `folderPath`; `returnType: {"type": "String"}`, `returnName` | `(create JavaActions$JavaAction Core "Folder" (JavaAction …))` |
| Type parameter `RecordType` | `typeParameters: ["RecordType"]` in the create | `:typeParameters ("RecordType")` in the create |
| Parameter `Record` of that type parameter | then `ped_update_document`, `add` on `/actionParameters`, `type: {"type": "Object", "typeParameterId": "$id(/actionTypeParameters/0)"}` | then an insert into `actionParameters`, `(:type "Object" :typeParameterId "<full id>")`. The read's short id is refused (as text on 11.17.0, as `(id "…")` on both): the full one is in the model service's read of the action, or `read-unit.mjs <Module.Action> --ids` a few seconds after the create (`TypeParameters`, `$ID`; 11.17.1 and 11.18.0, SPB-316). |
| The `.java` file | Isn't there after the create, nor after a `compile_java`: **start the app once**, stop it, then write between the `USER CODE` markers | the same |
| `compile_java` | Before that first start it fails over other modules' files. After it: `Compilation succeeded.` in 4 to 15 s, and a deliberate mistake is named by file and line | the same; one call on 11.18.0 ran past the connection's 30 s |
| Calls from a microflow | `Microflows$JavaActionCallAction`, set on the activity, then a mapping per parameter. **A type parameter takes no mapping of its own** (`Reference … not found`); it follows the object given | `(set (id …) :action (JavaActionCallAction …))` |
| Run | A start-up flow calling all three: 0 errors, and the app started, which it does only if the root URL, the object's key and the registering all came back | the same on 11.17.0 and 11.18.0; the log also shows `Test-proof endpoint registered` |

- **A `typeParameterId` left out isn't refused cleanly** (11.16.1): the call answers a 500 (`contains invalid by-id reference`, in Studio Pro's log: `java-500-log-line.txt`), yet the parameter is there, pointing at no type parameter. So after a 500, read the action back before trying again.
- **`/app-logs/app.log` couldn't be read on 11.16.0 and 11.16.1** (`Cannot read properties of undefined (reading 'trim')`), so what the flow logged wasn't seen; its end returned true only if all three gave their value (Mendix stops a start whose start-up flow returns false).
- The starter has Claude make them wherever the connection has `compile_java` (11.16.0 and later), and asks Josh for A4 to A6 elsewhere (SPB-316).

## Studio Pro 11.16.0 and 11.16.1 — their test apps (SPB-259, 2026-12-24)

Both answer like 11.15.0: document tools, the `filters` error check, `mf-build`'s 11.15.0 form, every access rule change
(evidence: `planning/reviews/spb-259-evidence/`, `11.16.0.md` and `11.16.1-no-screen.md`). 11.16.1's steps that take the screen pass too (`planning/reviews/version-runs/11.16.1-screen.md`).
New beside 11.15.0's tools: `compile_java` and `ped_delete_document`.

| What | Result |
|---|---|
| **Create a layout** | Works (11.15.0 refuses it). Left without a placeholder it is made all the same, with an error the module's check reports: `No placeholder with the name 'Main' found. There should be exactly one.` (CE0848; the check names the layout, `mx check` too). Send the placeholder with it: `documentContent: {"$Type": "Pages$Layout", "name": "<Name>", "content": {"$Type": "Pages$WebLayoutContent", "layoutType": "Responsive", "widgets": [{"$Type": "Pages$Placeholder", "name": "Main"}]}}`. One already made is put right with an `add` of the same placeholder on `/content/widgets`. Both read back, and `mx check` finds 0 errors. A full layout and a page using it: *A full layout on 11.16.0 and 11.16.1*, above (SPB-308). |
| Create a Java action | Works (11.15.0 refuses it); with a name only, no errors. With a return type, a type parameter and a parameter, its code, a compile and calls to it: *The starter's Java steps*, above (SPB-308). |
| Create a snippet | Refused: `Document type 'Pages$Snippet' cannot be created`. |
| **"Request timed out" on a change** (11.16.0) | Seen twice in one run while the box was busy, on a small microflow update and on a microflow create. **Probably slow, not held by a window; that is inferred, nobody looked at the windows at the time.** It rests on Studio Pro's log, where an answer too late to be used came in at about the time each call ran out (`received mcpResponse with unknown messageId`; the ids weren't matched to the calls) with nobody there to press anything, and on trying again: it didn't come back in some 90 further changes in five openings, most under 3 s and the slowest 17 s, with Studio Pro held to a sixth of the processor for part of them. The windows were watched in two of the five: only Studio Pro's own `Progress` came up, and went by itself. As on every version: read it back, never send it again. |
| **Every change times out until Studio Pro is reopened** (11.16.0, seen once) | A web page inside Studio Pro had crashed, almost certainly the one that answers the connection (the log doesn't name it). Studio Pro stays open and its log says so: `WebView2 process failed: RenderProcessExited (Reason: Crashed, exit code: -1)` (`%LOCALAPPDATA%\Mendix\log\<version>\log.txt`). It came 4 s after a small microflow update was sent; that call and the other two over the next 90 s each ran out of time, while the model service still answered. Closing Studio Pro and opening it again put it right. Why it crashed isn't known; memory wasn't short (9 of 16 GB used). 11.15.0's log on the same box has the same line once, so it isn't 11.16's alone. When calls keep timing out, look for that line before trying again. Evidence: `planning/reviews/spb-259-evidence/review-fixes/`. |
| 11.16's tool permissions | They are for Studio Pro's own chat (`requestPermissionIfNeeded`, in its files). The connection runs a tool without asking them, and no permission window came up in the runs. |

## Studio Pro 11.15.0 — Ameristar Orion X POC, 2026-10-22

### Tools

16 tools: `execute_handler`, `glob`, `list_modules`, `ped_check_errors`, `ped_create_document`,
`ped_create_module`, `ped_find_document`, `ped_get_schema`, `ped_list_folder`,
`ped_read_document`, `ped_update_document`, `pg_patch_page`, `pg_read_page`, `query_handlers`,
`read_file`, `write_file`.

Against 11.12.2 (17 tools): `execute_handler` and `query_handlers` are new;
`install_marketplace_module`, `read_skill` and `search_mendix_knowledge_base` moved behind
`execute_handler` as handlers.

Handlers (`query_handlers` list): `batch_translate`, `check_translation_status`,
`find_text_usages`, `install_marketplace_module`, `list_text_containers`, Marketplace component
search, `mendix_app` (run / stop / status), `reset_translations`, `search_mendix_knowledge_base`,
`vc_commit`, `vc_push`. The suite blocks `vc_*` (but on 11.15.0 to 11.18.0) and refuses `mendix_app` run/stop unless `allowRunApp` is true.

`ped_check_errors` takes `filters: {documentType, documentNamePrefix, severities}` and
`pagination`; 11.12.2 took `documents: [{documentType, documentName}]`. Returns
`No errors found.` when clean.

### Read-only results

| What | Result |
|---|---|
| Studio Pro skills over the connection | 21, at `/skills/<name>/SKILL.md`: oql-select, version-control, workflow-update, workflow-common, microflow-common, microflow-expressions, microflow-xpath, microflow-unit-testing, validation-microflow, send-email-common, database-connector-common, javascript-action, page-gen-common, glyph-icons, theming, design-properties, navigation, document-template, data-importer-common, folder-structure, writing-skills. `data-importer-common` returned empty once. |
| Version-control state | `/version-control/status.json`, `commits.json`, `changes.json` readable. |
| Snippets | `ped_find_document` → `Unknown document type 'Pages$Snippet'`. A constructor schema exists; creating one is untested. |
| Layouts | `ped_find_document` → `No API registered for unit type 'Pages$Layout'`. Not reachable. |
| Nanoflows | `Unknown document type 'Microflows$Nanoflow'`. Not reachable; round-trip still needed. |
| Project settings, project security, navigation | Readable with `ped_read_document` (document name omitted). Writes work: time zones, after-startup flow, constant overrides, security settings, menu items and role-based home pages were all written on Ameristar Orion X. |
| Settings found | `RuntimeSettings.useOQLVersion2` (on in the fresh app), `scheduledEventTimeZoneCode` (default `Etc/UTC`), `ProjectSecurity.strictMode` (default true), `securityLevel` (default `CheckNothing`). |
| Access rule constructor | `defaultMemberAccessRights` defaults to `ReadWrite` on create, `None` on read. Always send `None`. |
| Port | Bound 7790 exactly as set in Preferences; the 11.13+ automatic fallback did not come into play. |
| Theme files | `/theme/web/login.html` and `themesource/*/public/*` are readable with `read_file` but not listed by `glob`; a fresh app has no `index.html`. Writing them is untested. |
| New module | Comes with `web/main.scss` and `settings.json` at once. |
| Page layout | A page read shows `layout` as a plain string (`Module.Layout`) with content in `slot: "Main"`. Replacing it by patch is untested. |
| App icon | A fresh app's `appIcon` points at `Atlas_Core.Content.Mendix`. |
| Theme compile | The starter's theme with every optional Atlas switch on compiles with 11.15.0's bundled Sass (958 KB → 595 KB); Data Widgets' styles unchanged. |
| Widget HTML | No core widget's HTML changed between 11.12.2 and 11.15.0; only ScrollContainer's key event (keyup → keydown). |

### Write results (approved by Josh; module `ZZ_ConnTest`, `scripts/probe-writes.mjs`)

| What | Result |
|---|---|
| Create a module | Works (`ped_create_module`, 1.4 s). |
| Create a microflow, then a check filtered by `documentNamePrefix` | Works; `No errors found.` A start → end flow with `$id(/objects/n)` references is accepted. |
| **Does a write save itself?** | **Yes.** With no Ctrl+S, the `.mpr` timestamp moved to the write time, five new unit files appeared under `mprcontents/`, `git status` showed 9 changed files, and `/version-control/changes.json` listed the new documents as Added. Disk matches the live model after every write. |
| Create a snippet | Refused: `Document type 'Pages$Snippet' cannot be created`. |
| Create a layout | Refused: `Document type 'Pages$Layout' cannot be created`. |
| Add, then remove, a module role | Both work; the role is gone on read-back. |
| Access rule inside a new entity's `add` value | **Silently dropped**: the entity is created with no access rules and the call reports success. Add rules with a separate `add` on `/entities/<i>/accessRules`. |
| Add, then remove, an access rule | Both work; the rule is gone on read-back and the module checks clean. Access **can** be reduced on 11.15. |
| Run, status, stop the app (`mendix_app`) | All work. `run` returned at once with the URL; `status` reported `running: true` after ~90 s on a first run (database created, 610 sync commands) while the log was still at "Synchronizing model objects" and the page did not yet answer. Treat `running: true` as "started", and wait for the app to answer before using it. `/app-logs/app.log` was readable while it ran on the test app, but empty on Ameristar Orion X (below). `stop` returned "App stopped successfully." |
| Undo after a write | Not tested (Josh declined). |
| Create a Java action | Refused: `Document type 'JavaActions$JavaAction' cannot be created` (Ameristar Orion X, 2026-10-22). |
| Change a Java action's definition | Refused: `Document type JavaActions$JavaAction is read-only`. Reading works. Return type, type parameters and parameters are Josh's Studio Pro step. |
| Rename a user role | Refused: `Element type does not support renaming`. Add a new role instead. |
| Several adds to one array in one call | Land in **reverse** order (entities, associations, template arguments, constant overrides, user roles), and `$id(/entities/N)` in the same call resolves against the reversed array. One add per array per call: `microflows.md`, `domain-model.md`. |
| Entity access after adding rules over the connection | "Entity access is out of date" until Josh clicks Update security in the domain model editor; no tool or handler does it. The rules had listed only the entity's own members. Sending a member access for every member should avoid it (`security.md`; unverified on 11.15). |
| Timeout landing anyway | **Yes.** An 11-flow `ped_create_document` and a Marketplace install both timed out and had landed (Ameristar Orion X). Re-read and classify; create at most 4 documents per call. |

### Seen during the first setup run (Ameristar Orion X, 2026-10-22)

| What | Result |
|---|---|
| Page → microflow parameter mapped through the data view (`variable: {widget}`) | Accepted, then "arguments … need to be refreshed". `expression: "$currentObject"` works (`pages.md`). |
| `DS_` flow with entity access on, writing the holder's read-only `TotalCount` | Error check clean; fails at runtime, seen only in the browser console. Run it with entity access off (`grid-tables.md`). |
| Nested values in one add | Dropped or refused: a `ConstantValue` override's `sharedOrPrivateValue` is silently dropped (`app-settings.md`); log template arguments inline are refused ("node must be JsonValue"); a retrieve's custom `range` in the same op is refused (`expressions-and-errors.md`, `microflows.md`). Set the shell, then the nested part in its own op. |
| `None` member access on a non-persistent entity | Invalid; Studio Pro flags the rule (`security.md`). |
| Cross-module association to `System` | Must keep owner `Default`. |
| Index attribute | Stored as an id; send `$id(...)`, not the qualified name the schema text asks for (`domain-model.md`). |
| Menu item caption | A plain string in the `Menus$MenuItem` constructor, not a `Texts$Text` (`navigation.md`). |
| **The first check after opening** (11.12.2, 11.12.6, 11.15.0 and 11.17.0, SPB-293) | Until Studio Pro's checker has first run on the opened app, every check answers `No errors found.` / `No problems found`, whatever is wrong: in 12 opens on a busy machine up to 3 s in eight, 23 to 36 s in three and past 85 s in one. Some answers in that time are `checking is taking longer than usual`. No answer of Studio Pro's own tells that time from a real clean one: the first real check can be number 1 or 2, and be from before the last change (11.15.0 cleared a broken microflow 6.7 s after the change, though its checker had run). `mx check -j <file>` on the saved app does: 8 to 9 s on the test apps, with each error's module and document. Afterwards a change shows within about 1.5 s, and the number moves only when the model changes. Studio Pro numbers its checks from 1 again after a reopen. `lib/error-check.mjs`; `planning/tools/prove-first-check.mjs`. |
| **Stale `ped_check_errors`** | The same `Check ID: N` came back after later writes (IDs 6, 7, 23), with false errors and false clean results. It cleared when Studio Pro went idle or a dialog was closed. Treat an unchanged check ID after a write as no verdict: wait, re-check, and after two tries park the document (`scripts/check-all.mjs`, `scripts/park.mjs`). |
| `mendix_app run` | Twice returned without starting a build. Retry once if no fresh build appears; `scripts/app-run.mjs` does this. |
| App port | Moved from 8080 to 8081 when 8080 was taken, without saying so. Read the real port before calling the app (`scripts/app-run.mjs` prints `URL=`). |
| `/app-logs/app.log` | Empty over the connection for the whole of that run. Readable in a later run (SPB-030, 2026-11-16): `read_file /app-logs/app.log` returned the whole runtime log, the after-startup flow's lines included. On 11.12.2 there is no `/app-logs` route at all ("No virtual file system plugin matches"). |
| Create a layout, snippet or scheduled event | Refused (layouts and snippets above; scheduled events the same). Scheduled events: `jobs.mjs` through the model service (`scripts.md`, *Scheduled events*; SPB-052). |
| Read a scheduled event | Not reachable over the connection. `jobs.mjs show event`, or the unit from disk with `scripts/read-unit.mjs`. |
| Java action create and update | Both refused (above). Reading works. Definitions are Josh's on this version; from 11.16.0 Claude makes them (`java-actions.md`). |
| Move, rename or delete a document, folder or module | No tool on the connection. Done through the model service with `restructure.mjs` (`scripts.md`, *Delete, rename and move*); module rename is refused there too (`MODULE_RENAME_FORBIDDEN`): Josh's Studio Pro step. |

Clean-up: the connection has no delete tool (`restructure.mjs` deletes through the model service now). Josh deleted `ZZ_ConnTest` in Studio Pro; on
11.15 that deletion is on disk at once too, and nothing was ever committed.

- **Popup size is writable (11.15.0, Ameristar Orion X 2026-10-23).** `Pages$Page.popupWidth`,
  `popupHeight` and `popupResizable` are plain properties: `ped_update_document` set on `/popupWidth`
  lands and reads back. Not `canvasWidth`: that is only the editor canvas in Studio Pro (Josh set it
  thinking it was the popup width). A builder that reports "the page tools cannot reach popup width"
  is wrong; set it.

## Studio Pro 11.12.2 — WebCoQuote proof copy, 2026-11-03

| What | Result |
|---|---|
| **Data grid 2 styling** (`probe-grid-styling.mjs 7782 SalesQuotation.RFQ_Worklist`) | WRITE: outside the grid sticks (`option:Card style` on a layout grid); inside the grid dropped silently (`option:Align self` on a filter). STRIP: a widget added outside the grid left the toolbar's and empty message's design properties intact (3 widgets, all SURVIVED). Column-content styling had already been stripped on that copy, so the column-content strip WebCoQuote saw on 2026-10-15 was not re-run. |
| Port | Bound 7782 (Preferences said 7790; the workspace said 7787). `which-app.mjs` reported "nothing listening on 7787" rather than trusting the setting. |
| `list_modules` | Answered `Backend failed ... 400` once during start-up; page reads worked. |
| Does a write reach disk? | After two page writes and no Ctrl+S, `git status` showed `Sales.mpr` and one unit modified. The carried-over row below ("stays in memory until Ctrl+S") did not hold on this copy. |
| Root replace from a page read | `page-guard.mjs revert` put a 50-widget page with a Data grid 2 back byte-identical after a title change and a widget add; the grid's own styling survived. |

## Studio Pro 11.12.2 — Titan Time (carried over, not re-tested)

- A write that times out at 30 s still lands.
- Ctrl+Z in Studio Pro does not undo a connection write.
- Access can be added but never reduced. **No longer true on 11.15.0** (see above).
- A write stays in memory until Josh's Ctrl+S. **No longer true on 11.15.0**: writes save
  themselves.
- Array adds can land in reverse order (11.15's tool description now says same-path index
  operations are handled server-side).
- Pages created without a folder land at the module root.
- `ped_check_errors` refuses snippets: `No API registered for unit type 'Pages$Snippet'`
  (re-checked 2026-09-02). `ped_find_document` / `ped_read_document` reject the type too, so a
  snippet is read only from disk (`lint-toolkit/reference/snippet.md`). Re-check on newer versions.
- Removes are not atomic and don't shift indices: several removes on one array in one call delete
  the wrong elements, silently. Remove one element per call and re-read. Re-check on newer
  versions.

