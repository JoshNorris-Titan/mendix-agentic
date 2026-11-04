# SPB-112 sort rows: (id, what differs, mark, where / reason, bucket)
# marks: S=suite, P=project, O=out of date.
# buckets: here | sd (screen-demo targets) | pc (pre-commit on 11.12) | pg (screen-edit safety) | mx (write guards) | 102 (project move)
GROUPS = []
def g(name, rows, already): GROUPS.append((name, rows, already))

g("Microflow tidier (your personal copy)", [
 ("mf1","The suite's rule file header still says it is for Titan Time.","S","Neutral header; keep the flows it was measured on.","here"),
 ("mf2","Your copy hard-codes Titan Time's port; the suite reads each project's own.","O","Replaced by the port setting.","here"),
 ("mf3","Your copy has a batch dry-run that lists flows with the command-line tool.","O","Dropped on purpose in suite 0.3.0; the suite lists flows over the connection.","here"),
], "Formatter code byte-identical; the suite adds a check-one-flow-first note for newer Studio Pro. Your copy is older than the suite's (its newer date was a cache file).")

g("Log check (Titan Time)", [
 ("cl1","Titan Time's copy signs in with the old key, which stops working 2027-02-01.","O","Replaced by the personal access token.","here"),
 ("cl2","Titan Time's app id is written into the copy.","P","Set cloud.subdomain = titantime100, or the suite stops with NO-APP.","102"),
 ("cl3","When Development is down, check the e2e suite's recent runs and its morning window.","P","Titan Time project rule.","102"),
 ("cl4","Titan Time's log names and its known harmless messages are written into the copy.","P","Titan's docs/log-nodes.md and the known-noise section of docs/environments.md (neither exists yet).","102"),
 ("cl5","The suite counts every Critical as a problem; that assumes the starter's logging habits.","S","Only for starter-style projects; otherwise a warning.","here"),
], "Digest logic, environment choice, offline mode, token safety and checks are already in the suite.")

g("Release notes (Titan Time)", [
 ("dp1","When no summary was posted, match a ticket by its evidence file and its description. Added after the suite took its copy.","S","General: any project that stops posting summaries needs it.","here"),
 ("dp2","The suite dropped an upper bound: a ticket Done between that date and the first new commit.","S","Without it the suite can leave out a ticket.","here"),
 ("dp3","Delete the probe videos afterwards.","S","Cleanup applies everywhere.","here"),
 ("dp4","A working overlay that draws the browser tab, for icon and title tickets.","S","Into screen demo as a helper, without Titan's paths or accounts.","sd"),
 ("dp5","The suite should name the ticket board's site setting when it reads tickets.","S","Small wording fix.","here"),
 ("dp6","Titan Time's videos are recorded on cloud dev, never the mirror; only dev recordings count.","P","Titan Time rule (only its tooling can record dev).","102"),
 ("dp7","Migrations recorded by ticket in Titan's reference docs; the history-week tip; test account names.","P","Titan Time facts.","102"),
 ("dp8","Titan's app and ticket key are written into the copy.","P","cloud.subdomain and jira.project = TT.","102"),
 ("dp9","Old key-based build listing.","O","Replaced by the suite's builds reader.","here"),
], "Page builder and checker, naming, footer and spec are already general in the suite.")

g("Pre-commit check (Titan Time and WebCoQuote)", [
 ("pc1","On Studio Pro 11.12 the suite can't see the full list of model changes; both projects run 11.12.2.","S","A fallback for versions before 11.15.","pc"),
 ("pc2","No step runs lint, even when a project turns it on. Both projects lint at this step.","S","Run lint when it is on, with a LINT report line.","pc"),
 ("pc3","WebCoQuote has no unit tests by your decision; the suite would write them anyway.","S","A switch that turns unit tests off; it then lists clicks to try instead.","pc"),
 ("pc4","Where no test folder is set, propose one before writing the first test.","S","The suite assumes the starter layout today.","pc"),
 ("pc5","Assert on the outcome the ticket asked for, not on how it was built.","S","One general line.","here"),
 ("pc6","Removing items is not atomic and doesn't shift positions: one item per call.","S","Into tested limits, seen on 11.12.2.","here"),
 ("pc7","Titan's check that duplicated screen regions agree; WebCoQuote's mirror check before this step.","P","Project steps, or a suite switch for extra checks (both projects have one).","pc"),
 ("pc8","Titan's end-to-end layer: sweep the separate test repo, never add a spec, fixes as their own PR.","P","Titan Time rules.","102"),
 ("pc9","Titan's docs map, and Titan deletes a finished plan (the suite keeps it).","P","Titan Time rules that override the suite.","102"),
 ("pc10","Titan allows one test-context parameter in a unit test; the suite allows none.","P","Titan rule, or the no-parameter rule only for starter-style projects.","102"),
 ("pc11","Hands-off runs write new tests in the test repo; Titan's rule says no new spec unless you name it.","S","Conflict: hands-off runs add no e2e spec unless the project allows it.","pc"),
 ("pc12","Old ways to find affected tests, run tests, and show a test can fail.","O","Replaced by the suite's scripts, which are stronger.","here"),
], "Change-set rules, test layout, verdicts, fixtures, secrets, commit keys, docs checks and limits are already in the suite.")

g("Screen demo (Titan Time and WebCoQuote)", [
 ("sd1","Both projects record the design mirror, not the real app; the suite records only the real app.","S","A setting to pick the target: app (default) or mirror.","sd"),
 ("sd2","With the mirror: record at the mirror hand-off, prove it's the right mirror, sign in through the address, hide the mirror's own bar, stop any server started.","S","Comes with the mirror target.","sd"),
 ("sd3","Captions name the mirror's known limits (no email, popups as pages, no uploads).","S","Merge both projects' lists.","sd"),
 ("sd4","A popup helper that falls back to the page when no popup is open.","S","Safer; keep the suite's default.","here"),
 ("sd5","Recording cloud dev when you ask: its own sign-in, always sign out, look don't change.","S","A dev target, with the address and sign-in fields as settings.","sd"),
 ("sd6","Grid helpers: header filter, sort by column, pick the nth, radio pick, status filter.","S","Reusable on any app.","here"),
 ("sd7","If you ask for the real app, say so and ask first.","S","Comes with the mirror target.","sd"),
 ("sd8","Mirror port (Titan 5173/5174, WebCoQuote 5180); Titan skips some lanes and its styling fast lane.","P","Project settings and rules.","102"),
 ("sd9","Hard-coded recordings folder and workspace lookup; WebCoQuote's fixed waits and one ticket's scripts; the license-seat reason.","O","Replaced by the suite library and settings; signing out frees a seat.","here"),
], "Dev evidence, contact sheets, frames, batches and troubleshooting are already in the suite.")

g("Model review (Titan Time and WebCoQuote)", [
 ("mr1","On versions that don't save by themselves, the parent also hands over its change list, to be checked.","S","Review gate and reviewer.","here"),
 ("mr2","Follow the reach of a change: pages using a changed snippet, users of a changed list of values.","S","Reviewer level 3.","here"),
 ("mr3","Read the server's own instructions first; if it can't be reached, say so instead of reviewing.","S","Reviewer start.","here"),
 ("mr4","Say whether the change is saved; label each finding by whether it came from the live model or the stale disk.","S","Reviewer report.","here"),
 ("mr5","On 11.12.2 access can be added but never reduced; flag a reduction reported as done.","S","Version-aware security check.","here"),
 ("mr6","Date boundaries at level 3; for a removed or renamed element, find what still refers to it; scaffolding left in the model.","S","Gaps in the reviewer's checklist.","here"),
 ("mr7","Level 1 names its rows; level 5 covers what the tier would skip.","S","Clearer level definitions.","here"),
 ("mr8","When a widget changes, search the project's test repo for its selector.","S","Only when the project has a test repo.","here"),
 ("mr9","The command-line tool's misreads on 11.12.2; don't refresh its catalog by reflex.","S","Lint toolkit reference.","here"),
 ("mr10","The report must stand on its own.","S","Reviewer report.","here"),
 ("mr11","Each project's Jira details and its own am-I-on-the-right-app checks.","P","jira.* and identity.* settings.","102"),
 ("mr12","Titan's week vs invoice-month rule, its money paths and email types, its separate test repo.","P","Titan Time rules.","102"),
 ("mr13","Titan Time keeps its Claude settings folder in its checkout on purpose; the suite flags that as a stray.","P","Conflict: Titan needs a rule saying its checkout carries it.","102"),
 ("mr14","Old gate numbers, live Jira reads, extra tools, the wrapper shape, single named grants, /code-review for text files.","O","Replaced by the suite's gates, ticket file, lean tools and access script.","here"),
], "Reviewer split, ignoring claims, re-tiering, error check, wiring, empty checks, error handling, time zones, strays, deploy table, report and limits are already in the suite.")

g("Lint shortcuts and rules (Titan Time and WebCoQuote)", [
 ("lt1","Four shortcuts the suite doesn't have: explore, snippet, validate, create entity.","S","Into the lint toolkit, written generally, paths and modules from settings.","here"),
 ("lt2","The suite's text has Titan's numbers and points at a create-entity shortcut it lacks.","S","Fixed with lt1.","here"),
 ("lt3","Snippet facts: what describing one gives, the error check refusing snippets, the no-references evidence, never fold Marketplace snippets.","S","Into the toolkit and tested limits.","here"),
 ("lt4","Tools that sync module security can silently delete grants.","S","General caution.","here"),
 ("lt5","The 'your changes are unsaved' line is only true on 11.12.","S","Worded by version.","here"),
 ("lt6","The suite says rebuild the catalog in full mode, but the projects' own guard refuses that; their workaround works.","S","A fix that works under the guard.","here"),
 ("lt7","A built-in rule contradicts the suite's naming rule for lists of values.","S","Note it in the toolkit.","here"),
 ("lt8","The rule for a house style the code never followed: the suite doesn't ship it.","S","Ship it neutral; a project turns it off in its register.","here"),
 ("lt9","The suite has no guard against the command-line tool's writes; the projects' own hook supplies one.","S","A suite guard, or the toolkit's claim is false in suite-only projects.","mx"),
 ("lt10","Always leave out the System module.","P","New setting lint.exclude, default System.","here"),
 ("lt11","Paths, module names, Titan's snippet history, its fold-and-register practice, its grant; neither project has lint switched on.","P","Existing settings (mprPath, identity, lint.enabled) and Titan rules.","102"),
 ("lt12","WebCoQuote's lint notes still describe Titan Time; turned-off rules tables; old pointers.","O","Replaced by each project's lint register and the authoring skill.","here"),
], "Unchanged rules and four identical shortcuts are already in the suite; its clean-or-blind check is ahead.")

g("Open Studio Pro (Titan Time and WebCoQuote launchers)", [
 ("ln1","There is no launcher you can run yourself; the suite's only one needs hands-off mode set up.","S","One launcher skill reading each project's settings.","here"),
 ("ln2","Check the port isn't already taken and there's enough memory before launching.","S","New setting for the memory floor (default 1.5 GB).","here"),
 ("ln3","Refuse a model saved by another Studio Pro version; if it's open in another, say close without saving.","S","Stops an accidental model upgrade.","here"),
 ("ln4","After a launch, say to reconnect; if the server starts then stops, point at the log and the fix.","S","Known failure.","here"),
 ("ln5","Warn when the checkout is on the wrong branch; offer a dry run.","S","New branch setting, default main.","here"),
 ("ln6","Your own launches shouldn't take a hands-off run's arguments.","S","New setting for launch arguments.","here"),
 ("ln7","Which-app markers and reserved ports per project.","P","identity.* and reservedPorts settings.","102"),
 ("ln8","Several checkouts per project, retire and migrate, config sync, window-title checks.","O","Retired in September; one checkout per workspace.","here"),
], "Path and port from settings, lock checks, refusing while the same version is open, the port write with backup, the launch wait and the connection check are already in the suite.")

g("What changed for a ticket (your personal summary)", [
 ("cs1","The closing summary borrows its block shape from your personal skill.","S","The shape moves into the suite.","here"),
 ("cs2","Ignore layout noise; flag suspicious leftovers; most important first; add a REMOVED block.","S","Into the closing summary.","here"),
 ("cs3","Work from committed history by ticket key, before and after, for flows, pages, entities and security.","S","An after-commit mode; the closing summary says this exists but nothing does it.","here"),
 ("cs4","Never run a writing command while the model is open; say so when a name can't be found.","S","Into the closing summary.","here"),
 ("cs5","Titan's prefixes, module and model file are written in.","P","Naming rules and model path settings.","here"),
], "Inferring the why from the ticket is already covered by the Gate 1 wording.")

g("Copies the suite already replaced", [
 ("rp1","Undoing a screen edit: the suite puts the whole screen back, which can lose grid styling; the old tool undid only what changed.","S","Targeted undo for simple edits.","pg"),
 ("rp2","The screen check misses a lost link inside dynamic text and a lost or changed action on a field.","S","Into the screen facts.","pg"),
 ("rp3","The builder has no 'port pages only through the mirror's tool' rule or its report fields, and no 'don't read the mirror during writes'.","S","Into the builder.","here"),
 ("rp4","On older versions, say plainly the work is live but unsaved, including when listing uncommitted files.","S","Builder and checkout check.","here"),
 ("rp5","Never write into the checkout on disk.","S","With a project list of allowed paths (Titan edits theme files there).","mx"),
 ("rp6","Each project's ticket board needs its own server name; recognise the exact not-granted error.","S","Into next-ticket.","here"),
 ("rp7","Neither project has its ticket board set; WebCoQuote's never-say words aren't set.","P","jira.* and outward.forbid settings.","102"),
 ("rp8","WebCoQuote's mirror confidentiality.","P","Stays in WebCoQuote's instructions.","102"),
 ("rp9","Grid-to-CSS migration tools, shell workarounds, stale-build guards, flagging additions.","O","Titan's migration ended; the suite reads the live model.","here"),
], "Role visibility check, bug hypothesis and commit-key paragraphs are fully covered.")
