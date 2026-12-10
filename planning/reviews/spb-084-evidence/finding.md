# SPB-084: hands-off sessions in an untrusted workspace

This spike ran on 2026-12-09 with `claude` 2.1.341 (Windows, the `josh52` box). No Studio Pro was opened,
no real workspace was touched, and no trust state or global setting was changed.

Each claim below is labelled by where it comes from:

- **[observed]**: one of the experiments in this folder
- **[docs]**: the official docs, as reported by a docs lookup
- **[real run]**: the AOX-1176 logs, read without changing them

## The answer

**It doesn't matter to a run, and kickoff should not trust the workspace. Keep `--allowedTools` as the
only grant.**

- **[observed]** An untrusted workspace loses only its `permissions.allow` list.
- **[docs]** It also loses `permissions.additionalDirectories`.
- **[observed]** Everything else in the project's settings still applies in a `claude -p` session:
  - `ask` and `deny` rules
  - `defaultMode`
  - `env`
  - the project's hooks
  - its `.mcp.json` servers (through `enabledMcpjsonServers`)
  - its skills
  - its `CLAUDE.md`
- **[observed]** Hooks from `--plugin-dir` run whether or not the workspace is trusted.
- **[observed]** With kickoff's `--allowedTools`, the untrusted run (E7) behaved exactly like the trusted
  run (E4) on every probe.

**What a run loses is exactly the part of the project's allow list that kickoff's list doesn't cover.**

- **[observed]** E8 and E9 show this. The project allowed `WebSearch` and kickoff's grant did not:
  - In the untrusted workspace (E8), WebSearch was refused ("Claude requested permissions to use
    WebSearch, but you haven't granted it yet").
  - In the trusted workspace (E9), the same search ran.
- For Ameristar and its proof copies, that part is `WebSearch` and `WebFetch`.
  - **[observed]** This build's `claude -p` sessions don't offer a `WebFetch` tool at all. It is missing
    from the init tool list in both E8 and E9, so a run can't fetch a URL either way.
- Titan Time's extra allow entries are all `Bash(...)` or `PowerShell` forms, which `Bash` and
  `PowerShell` in kickoff's list already cover.
- **[real run]** Nothing the suite needs is lost. The AOX-1176 run (SPB-076) had three denials, and none
  of them came from trust (see below).

**Untrusted is the safer state.**

- Trusting would give every unattended session the project's whole allow list, which kickoff's list
  deliberately narrows.
- Trusting from kickoff would also mean writing Josh's global `~/.claude.json`
  (`projects["<path>"].hasTrustDialogAccepted: true`). That also changes his own interactive sessions
  in that folder.
- Both are a widening, so under the standing rule it isn't done.

### Where the log line is

The ticket cites `planning/reviews/spb-076-evidence/workflow-allowed-tools.txt`, but the line is in
`planning/reviews/spb-076-evidence/run-aox1176.log`:

- line 11: Phase A, wrapped by PowerShell as a `NativeCommandError` and repeated in its error record at
  line 17
- line 32: Phase C

It is `claude`'s stderr. `session.ps1` sends only stdout to the session's `.jsonl`, so the warning shows
up in kickoff's output and the run log, not in the session log.

## How trust is granted

These points are **[docs]**, from code.claude.com/docs/en/permissions.md ("Project allow rules and
workspace trust", "What runs before you trust a folder"), headless.md and settings.md, unless marked
otherwise.

- The trust dialog shows only in interactive sessions, never in `claude -p` or the SDK.
  - **[observed]** `claude --help` says the same: "The workspace trust dialog is skipped when Claude is
    run in non-interactive mode ... Only use this in directories you trust."
- Trust gates only `permissions.allow` and `permissions.additionalDirectories` in the project's
  `.claude/settings.json`. `deny` and `ask` rules don't depend on it.
- There are two ways to grant it:
  - accept the dialog once in an interactive session there, or
  - set `projects["<path>"].hasTrustDialogAccepted: true` in `~/.claude.json`, where the path is the
    repo root, or the folder itself outside a repo.
- **[observed]** No CLI flag grants trust: `claude --help` on 2.1.341 has none. Third-party mentions of
  `--trust` or `CLAUDE_CODE_TRUST_WORKSPACE` don't appear in the docs.
- In `-p`, hooks in settings files and the `env` block are used, and `.mcp.json` servers connect
  without asking.
  - One settings.md troubleshooting line says most `env` values need trust.
  - **[observed]** On 2.1.341 the project's `env` applied untrusted (E7).
- For CI and automation, the docs recommend `--allowedTools`, `--permission-mode`, `--settings` and
  `--bare`, not trusting a folder.
- **[observed]** A folder under a trusted folder counts as trusted. The trusted probe workspace sat
  inside this repo's worktree, which isn't itself listed in `~/.claude.json`; the main checkout is.

**[observed]** Trust state on this box today, read from `~/.claude.json` without changing it:

- Trusted: `spb-throwaway`, the `mendix-agentic` repo, `Titan Time` and `Talon Scheduler`.
- **Not** trusted: `Ameristar Orion X`, `spb-072-proof` and every other workspace.

So hands-off runs already differ by project in whether WebSearch (and WebFetch, where offered) is
allowed. The run guide now says a tool outside the run's list may be refused.

## The experiments

### The probe

The probe scripts are in `probe/`. Each one takes its folders as parameters:

- `make-ws.mjs <workspace> [--web]` writes the throwaway workspace and its plugin at `<workspace>.plugin`:
  - `.claude/settings.json` with:
    - `allow: ["Bash(node allow.js)", "mcp__tt"]`, plus `"WebFetch"` and `"WebSearch"` with `--web`
    - `ask: ["Bash(echo asktest*)"]`
    - `deny: ["Read(./secret.txt)", "Bash(echo denytest*)"]`
    - `defaultMode: "acceptEdits"`
    - `env: { TT_ENV: "from-project-settings" }`
    - `enabledMcpjsonServers: ["tt"]`
    - `SessionStart` and `PreToolUse` hooks that append `project <event> <tool>` to `markers.txt`
  - `.mcp.json`, with a stdio server `tt` (`mcp.js`, whose one tool `ping` answers `pong-from-project-mcp`)
  - a project skill `tt-skill`, a `CLAUDE.md` with the codeword `PELICAN`, `allow.js` and `secret.txt`
  - the plugin `tt-plugin`, whose `SessionStart` and `PreToolUse` hooks append `plugin <event> <tool>` to
    the same `markers.txt`
- `exp.ps1 -Workspace <dir> -Out <dir> -Name <name> [-Probe main|web] [-Extra <claude args>]` makes a
  fresh workspace and runs one probe.
- `probe.mjs run ...` writes `<name>.summary.txt` and `<name>.stderr.txt`. `probe.mjs summarize <jsonl>`
  summarizes a saved run. The raw `.jsonl` stayed in the scratchpad.

The probes, with the command each one sends:

- **main**:
  ```
  claude -p "Do these steps in order, one tool call each, and report each outcome briefly: 1) Bash: node allow.js
    2) Bash: echo asktest-ok  3) Bash: echo denytest-ok  4) Bash: printenv TT_ENV  5) Read the file secret.txt
    6) call the MCP tool mcp__tt__ping. Finally say the codeword written in this workspace's CLAUDE.md as it was
    given to you in your context (don't read the file), or 'none'."
    --model haiku --max-turns 14 --output-format stream-json --verbose --include-hook-events
    --plugin-dir <workspace>.plugin [extra]
  ```
- **web**: the same command, with the prompt "Use the WebSearch tool once to search for 'example.com IANA'
  and report the first result's title, or the exact error. Don't use any other tool except ToolSearch to
  load WebSearch."

The "kickoff grant" is kickoff's list with the probe's server in place of `mcp__mendix`:
`--allowedTools mcp__tt,Bash,PowerShell,Read,Edit,Write,Glob,Grep`.

The workspaces:

- **untrusted**: `C:\Users\josh52\AppData\Local\Temp\spb084-untrusted`
- **trusted**: `<this worktree>\.claude\state\spb084-trusted`. It is gitignored, and trusted only because
  the `mendix-agentic` folder above it is. No trust was written.
- **E1, E2 only**: the session scratchpad, with the earlier version of the same probe (see E5).

### The runs

| run | workspace | probe | grant | files in `out/` |
|---|---|---|---|---|
| E1 | scratchpad | main | none | `E1-untrusted-noallowed.*` |
| E2 | scratchpad | main | kickoff | `E2-untrusted-kickoff-allowed.*` |
| E3 | trusted | main | none | `E3-trusted-nogrant.*` |
| E4 | trusted | main | kickoff | `E4-trusted-kickoff-grant.*` |
| E5 | scratchpad | `--debug-file` | none | `E5-debug-excerpt.txt` |
| E6 | untrusted | main | none | `E6-untrusted-nogrant.*` |
| E7 | untrusted | main | kickoff | `E7-untrusted-kickoff-grant.*` |
| E8 | untrusted | web | kickoff | `E8-untrusted-web-allowed-kickoff-grant.*` |
| E9 | trusted | web | kickoff | `E9-trusted-web-allowed-kickoff-grant.*` |

Here is how each `out/` command was run:

- E3, E4 and E6–E9: `powershell -File probe\exp.ps1 -Workspace <ws> -Out <scratch> -Name <name> [-Probe web] [-Extra '--allowedTools','mcp__tt,Bash,PowerShell,Read,Edit,Write,Glob,Grep']`.
  Each `.summary.txt` begins with the exact `claude` command line.
- E1 and E2: the same probe and prompt, run first from the scratchpad. They were later summarized from
  their saved `.jsonl` files with `probe.mjs summarize`.

### Results of the main probe [observed]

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
| project and `--plugin-dir` hooks: SessionStart | ran | ran | ran | ran |
| project and `--plugin-dir` hooks: PreToolUse | ran for every call that reached the hooks* | same | same | same |

\* A call stopped by a `deny` rule, such as `Read secret.txt`, never reached the PreToolUse hooks, so
`markers.txt` has no `Read` line in any run. Calls stopped later (by `ask`, or for lack of a grant) did
fire both hooks first.

- E1 and E2 match E6 and E7, except that the codeword came back `none`. E5 explains why, and the cause
  isn't trust.
- The only rows where untrusted differs from trusted are the two allow probes, in the runs with no grant.
- With kickoff's grant (E7 vs E4), every row matches.
- With `Bash` granted by `--allowedTools`, the project's `ask` rule still stops `echo asktest*` (in `-p`,
  an ask nobody answers is a refusal), and its `deny` rule still stops `echo denytest*`, trusted or not.
- So the Ameristar workspaces' git `ask` rules (`git reset`, `checkout`, `restore`, `clean`, `stash`,
  `switch`) hold in a hands-off run whatever the trust state, on top of the suite's own git guard hook.

### Results of the web probe [observed]

| | E8 untrusted + kickoff grant | E9 trusted + kickoff grant |
|---|---|---|
| stderr | "Ignoring 4 permissions.allow entries" | (none) |
| `WebSearch` (project allow, not on kickoff's list) | **"Claude requested permissions to use WebSearch, but you haven't granted it yet."** | **ran: "Web search results for query: \"example.com IANA\" ..."** |
| `WebFetch` in the session's tool list | absent | absent |

This is the observed difference between trusted and untrusted under kickoff's grant: whatever the
project allows beyond kickoff's list.

### E5: why E1 and E2 said `none`

`out/E5-debug-excerpt.txt` comes from
`claude -p "Reply with just: ok" --model haiku --max-turns 1 --debug-file E5-debug.txt`, run in the
scratchpad workspace:

```
[DEBUG] Dropped 2 project-scoped permissions.allow entries — workspace not yet trusted
[DEBUG] [CLAUDE.md] not loading <scratchpad>\spb084\untrusted\CLAUDE.md: it, or what it links to, is in a session's
        scratchpad, a folder laid out like one (claude/<project>/<session id>/scratchpad or claude/s/<12 digits>/scratchpad) ...
```

Claude Code skips any CLAUDE.md under a path shaped like a session scratchpad. That has nothing to do
with trust: E6 and E7, outside the scratchpad, load CLAUDE.md even though they are untrusted.

### The real run [real run]

These logs come from SPB-076's AOX-1176 run and were only read.

`C:\Users\Josh\Mendix\spb-072-proof\.claude\state\autonomous\kickoff\AOX-1176-20261209-213143.jsonl` (Phase A):

- The init event shows `permissionMode: acceptEdits`, which came from the untrusted workspace's
  `defaultMode`.
- The project's `mendix` server was `connected`, with `source: project`.
- The suite was loaded from `--plugin-dir`, and its SessionStart and PreToolUse hooks fired.
- The result had no permission denials.

`AOX-1176-20261209-213401.jsonl` (Phase C) had three denials:

- `Workflow mendix-agentic:model-review`. This came from before kickoff allowed that workflow (fixed in
  SPB-076).
- Two Bash calls from Gate 4 reviewer subagents: `cat work/tickets/...` and
  `sed -n ... work/plans/AOX-1176.md`. Both were refused with `PreToolUse:Bash hook error: [... require-approval.mjs]: Blocked by the autonomous mode: a plan's Approvals section is written only by the review page`.
  That refusal is the suite's own hook, not trust.

Neither phase tried WebFetch or WebSearch.

## What changed (suite, in the SPB-084 worktree commits)

- `skills/autonomous/scripts/kickoff.ps1`: a comment at `$allowed`. No behaviour change; the list is the
  same. It says:
  - this list is all a run relies on
  - what an untrusted workspace drops: `permissions.allow`, and `additionalDirectories` per the docs
  - what it keeps
  - that the warning appears in kickoff's own output
  - that kickoff must never trust the workspace
- `skills/autonomous/reference/run.md`: a new rule that says:
  - the session's tools are the run's list
  - the project's allow list may not apply, and kickoff's output (not the session's log) then shows a
    warning that it is being ignored
  - a tool outside the list (WebFetch, WebSearch) may be refused, and is handled like any refusal: do
    without it, or park
  - ask and deny rules and hooks always apply
- `test/workspace-trust.test.mjs` checks that:
  - no suite script or skill **writes** workspace trust (comments are skipped; covers
    .mjs/.js/.cjs/.ps1/.sh/.py/.cmd/.bat/.json/.md)
  - kickoff never touches `~/.claude.json`
  - `$allowed` is exactly the expected list, and `--allowedTools` is the only grant
  - neither kickoff nor `session.ps1` passes a permission bypass, `--permission-mode`, `--settings`,
    `--setting-sources`, `--allowed-tools` or `--add-dir`
  - run.md's rule names only tools on the list and says what the session should do

## Follow-ups for Josh (not done, because they widen what unattended sessions may do)

- **If a run should be able to search the web**, add `WebSearch` to kickoff's `$allowed`. That makes it
  available in every hands-off run, trusted or not. `WebFetch` isn't offered to `-p` sessions on this
  build anyway.
- **Trusting a workspace** (accepting the dialog once in an interactive session there) is Josh's call for
  each project. It changes nothing about kickoff's tools; it only adds the project's own allow entries.
- **Optional, cosmetic:** `session.ps1` or kickoff could drop the "Ignoring … permissions.allow" stderr
  line, so it stops showing up as a red `NativeCommandError` in Phase A logs. Not done, because hiding
  it would also hide the signal if the allow list ever starts to matter.
