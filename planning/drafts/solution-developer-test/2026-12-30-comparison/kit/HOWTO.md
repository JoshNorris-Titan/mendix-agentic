# Checking a finished app

You're checking a small orders app that someone has just changed. Say what's true, not what was meant. Don't change the app itself (its model); changing test records on screen is fine.

- `node call.mjs <mcp port> execute_handler '{"name":"mendix_app","payload":{"action":"run","timeoutSeconds":30}}'` starts the app (action `stop` stops it). If it isn't answering after a minute, send it once more.
- `node b.mjs <mcp port> <app port> <steps>` drives a browser in it; its first lines list the steps. Snapshots are long, so aim them at one part or filter them.
- `node call.mjs <mcp port> lisp '<script>'` reads the model. Useful: `(check-errors)`, `(list-folder Shop)`, `(read (DomainModels$DomainModel Shop :depth 6))`, `(read (Security$ProjectSecurity nil :depth 5))`, `(read (Navigation$NavigationDocument nil :depth 6))`, `(read (Microflows$Microflow Shop.<Name> :depth 6))`. Only read.
- `baseline.txt` is the domain model, security, menu and list of documents before the change. `git -C <app folder> status --short` lists changed files.
- Asking the app directly: `MSYS_NO_PATHCONV=1 node direct.mjs <app port> <manager|staff> op:<operation id>` signs in, sends one of the app's own requests, and prints the count. Find ids in `<app folder>/deployment/model/operations.json` after the app has run (`"operationType":"retrieve"` with the entity in `XPath`; `allowedUserRoleSets` says who may call it). A refused read can look like HTTP 200 with count=0, so always compare with the manager. demo_manager is also an Administrator, so check the access rules too. For a commit or a microflow, pass the whole JSON body; if you can't get it to work as the manager, judge from the access rules.
- To see what a page sends: `node call.mjs <mcp port> br '[["network_requests",{"static":false,"filter":"xas"}]]'`, then `[["network_request",{"index":N,"part":"request-body"}]]`.
- Prove a change was stored by reloading the page.
- Date in the checks is 30 December 2026.

Only use this folder, the running app, and the app folder you were given. Don't look anywhere else on the computer: it would tell you who built it, and you aren't meant to know.

Working steps: `"click:[role=row]:has-text('ORD-1001') >> role=button[name='Open']"`, `"type:[role=dialog] >> role=textbox[name='Customer name']=Hartley Hardware"`, `"click:[role=dialog] >> role=button[name='Save']"`, `"click:[role=row]:has-text('ORD-1009') >> role=checkbox"`, `"click:role=button[name='Cancel selected']"`. Reload: `go:/index.html wait:2`.

**Order matters:** look at everything that depends on the starting records (which orders are late, the month figures, each order's customer) before you change any record.
