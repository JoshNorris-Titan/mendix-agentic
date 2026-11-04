# Titan Time — workspace root

Three repos, one workflow. This file is the router; each repo has its own manual.

| Repo | What it is | Its manual | Git |
| --- | --- | --- | --- |
| `main\` | The Mendix model (`Titan Timee.mpr`), edited **only** through the Studio Pro MCP server on port 7782 | `main\CLAUDE.md` — the operating manual | **read-only**: never `commit` or `push`; Josh commits from Studio Pro |
| `ui\` | The React mirror — where changes are designed and approved before they reach the model | `ui\CLAUDE.md`, then `ui\README.md` | commit and push freely |
| `tests\` | The e2e suite (separate GitHub repo, at `..\Titan Time\tests`) | `tests\CLAUDE.md` | commit, push and open PRs freely |

## Two manuals load here

@main/CLAUDE.md
@ui/CLAUDE.md

Do not delete those lines. A nested `CLAUDE.md` loads only when a session reads a file beneath it,
and pure MCP model work never touches `main\` on disk — so without them the root has every *tool*
needed to edit the model and none of the *rules* for it. On 2026-09-16 a session here built TT-734's
follow-ups through hand-shaped `pg_patch_page` calls, skipping Gate 3 and the `port` pre-flight,
because it never saw `main\CLAUDE.md`.

**`tests\CLAUDE.md` is deliberately not imported** (2026-09-18): an e2e session loads it from its own
directory, and `main\CLAUDE.md` → *Tests* carries the parts that bear on model work. These import the
**checkouts**, not `shared\` — a root session drives `main` through *its* MCP port, so it must read
what a `main` session reads.

## Where work happens

**The mirror is the primary surface.** A change is built and approved in `ui\`, then ported into the
model: Gates 2 and 3 of the six-gate workflow in `main\CLAUDE.md`, which governs every **model**
change and is not optional. A change touching only the checkout's SCSS takes the styling fast lane in
`ui\CLAUDE.md` — same tripwire: the moment it needs a page's TSX, a widget name, a design property, a
caption or any model document, it enters at Gate 1.

## Non-negotiables that apply wherever you are

1. **Never `git commit` or `git push` in a model repo** (one whose git root holds a `*.mpr`). A
   PreToolUse hook enforces this by resolving the target, and no repo may run the work-destroying
   forms — `reset --hard`, `checkout -- .`, `restore .`, `clean -fd`, `stash drop/clear`.
2. **Never save or run the Mendix app.** No Ctrl+S, no F5, no faking a save through `write_file`.
   The normal end state of a ticket is *live in Studio Pro, unsaved*.
3. **Read `mendix://studio-pro/system-prompt`** before the first `mcp__mendix__*` call, and confirm
   the instance marker (`read_file("/theme/web/_instance-id.scss")`) names `main`.
4. **Disk is stale.** Every disk-based read reflects the last **Ctrl+S**, not the live model. The
   mirror's flow code reflects the last **F5**, which is later still. Say which clock your evidence
   came from.

## Quiet mode is the default here

Every session in this workspace runs in **quiet mode** — the contract in the `quiet-mode` skill,
standing, from the first turn, without waiting to be asked. Read the skill if you want the full
shape; this is the whole of it:

- **While working, say nothing.** No preamble, no "now I'll…", no mid-task recap, no announcing a
  tool before reaching for it. The terminal already shows the tool calls; prose that duplicates them
  is the noise this exists to remove.
- **When the work is done, reply with two numbered lists and nothing else** — **Changes** (what is
  now true that wasn't, in Josh's terms, at decision altitude rather than file-by-file) and **Next
  steps** (what is on him; "Nothing blocking" if that is the answer). No opening line, no closing
  offer. Anything that failed, was skipped or was left unfinished is its own item in list 1, never
  buried.
- **Three things still interrupt**: a real blocker, a question whose answer changes the work, and
  anything destructive or outward-facing — each handled exactly as it always was.
- **A question is not work.** When Josh asks something rather than assigning something, answer it
  properly in prose. The two-list shape is for finished work, not for conversation.

**What it does not silence.** A gate's deliverable is not commentary: Gate 1's plain-language
reflection, Gate 2's shots, `diff`, `blast` reach and decision log, Gate 3's decision report, Gate
4's findings and Gate 6's evidence doc all go out in full, in their own shapes. So do the fixed
`# Questions` and `# Next Steps` headings in `main\CLAUDE.md` → *Reporting while you build*, which
quiet mode generalizes rather than replaces: that rule covers Gate 2 through Gate 3, this one covers
everything else — the styling fast lane, e2e work, tooling, questions about the workspace.

Josh turns it off for a session by saying so ("loud mode", "you can be normal again"); the next
session starts quiet again, because this file loads every time. It lives here and not in
`shared\CLAUDE.md` so there is exactly one copy — a session in `main\`, `ui\` or `tests\` loads this
file on its way up from its own directory.

## Layout

- `instances.json` — the single source of truth for checkouts and MCP ports; `tt-instance.ps1`
  generates everything else from it (`launch`, `new`, `doctor`). Titan Time has **one** instance,
  `main` (port 7782). `main2\` and `main3\` were retired on 2026-09-15 and their folders deleted —
  never recreate or point a tool at them.
- `shared\` — Tier-A config synced *into* each checkout by `tt-instance.ps1 sync`. Edit the manual
  and the `.ai-context\skills\*.md` files **here**, not in a checkout, or the next `sync` overwrites
  them.
- The Atlas migration's page-edit records (`atlas-migration-edits\`) were removed from the workspace
  on 2026-10-09; the full copy is at
  `C:\Users\Josh\titan-agentic-config\archive\atlas-migration-edits-BACKUP-2026-09-16\`, and the
  migration itself is committed, so git history is the real way back.

## Slash commands, skills and agents

`/main` opens the model checkout in Studio Pro so its MCP server can serve the session — a personal
skill, so it works anywhere. Everything else (`/lint`, `/test`, `/explore`, `/snippet`, the
`e2e-autofix`, `model-code-review` and `pre-commit-check` skills, the `model-code-reviewer` subagent
and the rest) reaches this root through `.claude\{skills, commands, agents, lint-rules, tools}`,
which are **directory junctions into `main\`**, not copies — written by `tt-instance.ps1 sync`,
checked by `doctor`. **Edit them in `main\.claude\`; there is nothing here to edit.**
