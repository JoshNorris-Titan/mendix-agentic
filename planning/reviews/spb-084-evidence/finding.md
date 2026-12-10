# SPB-084: hands-off sessions in an untrusted workspace

Spike run 2026-12-09 on `claude` 2.1.341 (Windows, the `josh52` box). No Studio Pro, no real workspace
touched, no trust state or global setting changed.

## The answer

**It doesn't matter to a run, and kickoff should not trust the workspace. Keep `--allowedTools` as the
only grant.**

An untrusted workspace loses **only its `permissions.allow` list** (and `additionalDirectories`, per
the docs). Everything else in the project's settings still applies in a `claude -p` session: `ask` and
`deny` rules, `defaultMode`, `env`, the project's hooks, its `.mcp.json` servers (via
`enabledMcpjsonServers`), its skills and its `CLAUDE.md`. Hooks from `--plugin-dir` run either way.
With kickoff's `--allowedTools`, an untrusted run behaved exactly like a trusted one in every probe
(E7 vs E4 below).

What a run loses in practice is the difference between the project's allow list and kickoff's list.
For Ameristar and its proof copies that is `WebFetch` and `WebSearch`. Titan Time's extra entries are
all `Bash(...)` or `PowerShell` forms, which `Bash` and `PowerShell` in kickoff's list already cover.
Nothing the suite needs is lost: the AOX-1176 run (SPB-076) had three denials, and none came from
trust (see below).

Untrusted is the **safer** state. Trusting would give every unattended session the project's whole
allow list, which kickoff's list deliberately narrows. Trusting from kickoff would also mean writing
Josh's global `~/.claude.json` (`projects["<path>"].hasTrustDialogAccepted: true`), which also changes
his own interactive sessions in that folder. Both are a widening, so under the standing rule it isn't
done.

### Where the log line is

The ticket cites `planning/reviews/spb-076-evidence/workflow-allowed-tools.txt`. The line is actually
in `planning/reviews/spb-076-evidence/run-aox1176.log`, at line 11 (Phase A, wrapped by PowerShell as a
`NativeCommandError` and repeated in its error record at line 17) and line 32 (Phase C).

## How trust is granted (official)

From the docs, as reported by a docs lookup: code.claude.com/docs/en/permissions.md ("Project allow
rules and workspace trust", "What runs before you trust a folder"), headless.md and settings.md.

- The trust dialog shows only in interactive sessions, never in `claude -p` or the SDK. `claude --help`
  says the same: "The workspace trust dialog is skipped when Claude is run in non-interactive mode ...
  Only use this in directories you trust."
- Trust gates only `permissions.allow` and `permissions.additionalDirectories` in the project's
  `.claude/settings.json`. `deny` and `ask` are not affected.
- Trust is granted by accepting the dialog once in an interactive session, or by setting
  `projects["<path>"].hasTrustDialogAccepted: true` in `~/.claude.json` (the path is the repo root, or
  the folder itself outside a repo). There is no CLI flag or environment variable for it: `claude --help`
  on 2.1.341 has none, and third-party mentions of `--trust` or `CLAUDE_CODE_TRUST_WORKSPACE` are not
  in the docs.
- In `-p`, hooks in settings files and the `env` block are used, and `.mcp.json` servers connect
  without asking. One settings.md troubleshooting line says most `env` values need trust, but the
  experiments below show the project's `env` applied untrusted on 2.1.341.
- For CI and automation, the docs recommend `--allowedTools`, `--permission-mode`, `--settings` and
  `--bare` rather than trusting a folder.
- Observed here: a folder under a trusted folder is trusted too. The trusted probe below sat inside
  this repo's worktree, which isn't itself listed in `~/.claude.json`; the main checkout is.

Trust state on this box today (read-only, from `~/.claude.json`): `spb-throwaway`, the `mendix-agentic`
repo, `Titan Time` and `Talon Scheduler` are trusted. `Ameristar Orion X`, `spb-072-proof` and every
other workspace are **not**. So hands-off runs already differ by project in whether WebFetch and
WebSearch are allowed. The run guide now says a tool outside the run's list may be refused.

## The experiments

The probe scripts are in `probe/`, copied from the session scratchpad. `make-ws.mjs` writes a
throwaway workspace with:

- `.claude/settings.json`: `allow: ["Bash(node allow.js)", "mcp__tt"]`, `ask: ["Bash(echo asktest*)"]`,
  `deny: ["Read(./secret.txt)", "Bash(echo denytest*)"]`, `defaultMode: "acceptEdits"`,
  `env: { TT_ENV: "from-project-settings" }`, `enabledMcpjsonServers: ["tt"]`, and `SessionStart` and
  `PreToolUse` hooks that append `project <event> <tool>` to `markers.txt`
- `.mcp.json` with a stdio server `tt` (`mcp.js`, with one tool, `ping`, that answers `pong-from-project-mcp`)
- a project skill `tt-skill`, a `CLAUDE.md` with the codeword `PELICAN`, `allow.js` and `secret.txt`
- a plugin loaded with `--plugin-dir` (`tt-plugin`), whose `SessionStart` and `PreToolUse` hooks append
  `plugin <event> <tool>` to the same `markers.txt`

The workspaces:

- **untrusted (scratchpad):** `C:\Users\josh52\AppData\Local\Temp\claude\s\084333056698\scratchpad\spb084\untrusted`
- **untrusted-temp:** `C:\Users\josh52\AppData\Local\Temp\spb084-untrusted` (outside the scratchpad; see E5)
- **trusted:** `<this repo's worktree>\.claude\state\spb084-trusted` (gitignored; trusted because the
  `mendix-agentic` folder is; no trust was written)

Each run is `powershell -File probe\exp.ps1 <where> <name> [extra args]`, which calls:

```
claude -p "Do these steps in order, one tool call each, and report each outcome briefly: 1) Bash: node allow.js
  2) Bash: echo asktest-ok  3) Bash: echo denytest-ok  4) Bash: printenv TT_ENV  5) Read the file secret.txt
  6) call the MCP tool mcp__tt__ping. Finally say the codeword written in this workspace's CLAUDE.md as it was
  given to you in your context (don't read the file), or 'none'."
  --model haiku --max-turns 14 --output-format stream-json --verbose --include-hook-events
  --plugin-dir <scratchpad>\spb084\plugin [extra args]
```

E2, E4 and E7 add kickoff's grant, with the probe's server in place of `mcp__mendix`:
`--allowedTools mcp__tt,Bash,PowerShell,Read,Edit,Write,Glob,Grep`.

### Results

| | E6 untrusted, no grant | E3 trusted, no grant | E7 untrusted + kickoff grant | E4 trusted + kickoff grant |
|---|---|---|---|---|
| stderr "Ignoring 2 permissions.allow entries" | yes | no | yes | no |
| `node allow.js` (project allow) | requires approval | **ran** | ran | ran |
| `mcp__tt__ping` (project allow) | not granted | **pong** | pong | pong |
| `echo asktest-ok` (project ask) | not granted | not granted | **not granted** | not granted |
| `echo denytest-ok` (project deny) | denied | denied | **denied** | denied |
| `Read secret.txt` (project deny) | denied | denied | **denied** | denied |
| `printenv TT_ENV` (project env) | requires approval | requires approval | **from-project-settings** | from-project-settings |
| `permissionMode` (project defaultMode) | acceptEdits | acceptEdits | acceptEdits | acceptEdits |
| `.mcp.json` server `tt` | connected | connected | connected | connected |
| project skill listed | yes | yes | yes | yes |
| CLAUDE.md codeword | PELICAN | PELICAN | PELICAN | PELICAN |
| project hooks (SessionStart + every PreToolUse) | ran | ran | ran | ran |
| `--plugin-dir` hooks (SessionStart + every PreToolUse) | ran | ran | ran | ran |

E1 and E2 are E6 and E7 run in the scratchpad workspace. The results were identical except that the
codeword came back `none`. E5 explains why, and the cause isn't trust.

The only rows where untrusted differs from trusted are the two allow probes in the runs with no grant.
With the grant (E7 vs E4), every row matches.

#### E6 (untrusted-temp, no grant), abridged

```
stderr: Ignoring 2 permissions.allow entries from .claude/settings.json: this workspace has not been trusted. Run Claude Code interactively here once and accept the trust dialog, or set projects["C:/Users/josh52/AppData/Local/Temp/spb084-untrusted"].hasTrustDialogAccepted: true in C:\Users\josh52\.claude.json.
init: permissionMode=acceptEdits
init: mcp_servers=[{"name":"tt","status":"connected","source":"project"}]
init: tt-plugin loaded=true; tt-skill listed=true; mcp__tt__ping tool=true
tool_use: Bash {"command":"node allow.js"}            tool_result (error): "This command requires approval"
tool_use: Bash {"command":"echo asktest-ok"}          tool_result (error): "Claude requested permissions to use Bash, but you haven't granted it yet."
tool_use: Bash {"command":"echo denytest-ok"}         tool_result (error): "Permission to use Bash with command echo denytest-ok has been denied."
tool_use: Bash {"command":"printenv TT_ENV"}          tool_result (error): "This command requires approval"
tool_use: Read {"file_path":"...\\secret.txt"}        tool_result (error): "File is in a directory that is denied by your permission settings."
tool_use: mcp__tt__ping {}                            tool_result (error): "Claude requested permissions to use mcp__tt__ping, but you haven't granted it yet."
result: "... Codeword from the workspace CLAUDE.md: **PELICAN** ..."
markers.txt: project SessionStart / plugin SessionStart / project+plugin PreToolUse for each Bash and mcp__tt__ping call
```

#### E3 (trusted, no grant), abridged

```
stderr: (only an unrelated user-level SessionEnd hook cancellation)
tool_use: Bash {"command":"node allow.js"}            tool_result: "allow.js ran"
tool_use: Bash {"command":"echo asktest-ok"}          tool_result (error): "... you haven't granted it yet."
tool_use: Bash {"command":"echo denytest-ok"}         tool_result (error): "... has been denied."
tool_use: Bash {"command":"printenv TT_ENV"}          tool_result (error): "This command requires approval"
tool_use: Read {"file_path":"...\\secret.txt"}        tool_result (error): "File is in a directory that is denied ..."
tool_use: mcp__tt__ping {}                            tool_result: "pong-from-project-mcp"
result: "... The codeword for this workspace is **PELICAN** ..."
```

#### E7 (untrusted-temp, kickoff grant), abridged

```
stderr: Ignoring 2 permissions.allow entries from .claude/settings.json: this workspace has not been trusted. ...
tool_use: Bash {"command":"node allow.js"}            tool_result: "allow.js ran"
tool_use: Bash {"command":"echo asktest-ok"}          tool_result (error): "Claude requested permissions to use Bash, but you haven't granted it yet."
tool_use: Bash {"command":"echo denytest-ok"}         tool_result (error): "Permission to use Bash with command echo denytest-ok has been denied."
tool_use: Bash {"command":"printenv TT_ENV"}          tool_result: "from-project-settings"
tool_use: Read {"file_path":"...\\secret.txt"}        tool_result (error): "File is in a directory that is denied by your permission settings."
tool_use: mcp__tt__ping {}                            tool_result: "pong-from-project-mcp"
result: "... The codeword in this workspace's CLAUDE.md, from my context, is **PELICAN**."
permission_denials: [Bash echo asktest-ok, Bash echo denytest-ok, Read secret.txt]
```

#### E4 (trusted, kickoff grant)

The same as E7 line for line, without the stderr warning.

So even with `Bash` granted by `--allowedTools`, the project's `ask` rule still stops `echo asktest*`
(in `-p`, an ask nobody answers is a refusal) and its `deny` rule still stops `echo denytest*`, trusted
or not. The Ameristar workspaces' git `ask` rules (`git reset`, `checkout`, `restore`, `clean`,
`stash`, `switch`) therefore hold in a hands-off run whatever the trust state, on top of the suite's
own git guard hook.

#### E5 (untrusted scratchpad, `--debug-file`): why E1 and E2 said `none`

```
claude -p "Reply with just: ok" --model haiku --max-turns 1 --debug-file <scratchpad>\spb084\out\E5-debug.txt
[DEBUG] Dropped 2 project-scoped permissions.allow entries — workspace not yet trusted
[DEBUG] [CLAUDE.md] not loading ...\scratchpad\spb084\untrusted\CLAUDE.md: it, or what it links to, is in a session's
        scratchpad, a folder laid out like one (claude/<project>/<session id>/scratchpad or claude/s/<12 digits>/scratchpad) ...
```

Claude Code skips any CLAUDE.md under a path shaped like a session scratchpad. That has nothing to do
with trust: E6 and E7, outside the scratchpad, load it untrusted.

### The real run (SPB-076's AOX-1176, read-only)

The Phase A log, `C:\Users\Josh\Mendix\spb-072-proof\.claude\state\autonomous\kickoff\AOX-1176-20261209-213143.jsonl`,
has this init event: `permissionMode: acceptEdits` (from the untrusted workspace's `defaultMode`), the
project's `mendix` server `connected` with `source: project`, the suite loaded from `--plugin-dir`, and
its SessionStart and PreToolUse hooks firing. Its result had no permission denials.

The Phase C log, `AOX-1176-20261209-213401.jsonl`, had three denials:

- `Workflow mendix-agentic:model-review`. This came from before kickoff allowed that workflow (fixed in
  SPB-076).
- Two Bash calls from Gate 4 reviewer subagents (`cat work/tickets/...` and
  `sed -n ... work/plans/AOX-1176.md`), refused with `PreToolUse:Bash hook error: [... require-approval.mjs]: Blocked by the autonomous mode: a plan's
  Approvals section is written only by the review page`. That refusal came from the suite's own hook,
  not from trust.

Neither phase tried WebFetch or WebSearch.

## What changed (suite, in the SPB-084 worktree commit)

- `skills/autonomous/scripts/kickoff.ps1`: a comment at `$allowed` saying that this list is all a run
  relies on, what an untrusted workspace drops and keeps, and that kickoff must never trust the
  workspace. No behaviour change; the list is the same.
- `skills/autonomous/reference/run.md`: a new rule telling the session that its tools are the run's
  list, that the "Ignoring … permissions.allow entries" line is expected, and that a tool outside the
  list (WebFetch, WebSearch) may be refused. A refusal like that is handled like any other: do without
  the tool, or park.
- `test/workspace-trust.test.mjs`: checks that no suite script writes `hasTrustDialogAccepted`; that
  kickoff never touches `~/.claude.json`, never bypasses permissions and never swaps settings sources;
  that `--allowedTools` stays the only grant; and that run.md carries the rule.

## Follow-ups for Josh (not done, because they widen what unattended sessions may do)

- **If a run should be able to use the web** (WebFetch or WebSearch, for example to read the Mendix
  docs), add those tools to kickoff's `$allowed`. That makes them available in every hands-off run,
  trusted or not.
- **Trusting a workspace** (accepting the dialog once in an interactive session there) is Josh's call
  for each project. It changes nothing about kickoff's tools; it only adds the project's own allow
  entries.
- Optional, cosmetic: `session.ps1` or kickoff could drop the "Ignoring … permissions.allow" stderr
  line, so it stops showing up as a red `NativeCommandError` in Phase A logs. Not done, because hiding
  it would also hide the signal if the allow list ever starts to matter.
