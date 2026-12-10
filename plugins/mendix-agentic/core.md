# mendix-agentic: the core

The always-true rules of the suite, given to every session as it starts. The
detail is in the suite's skills, read when that work comes up. Keep this under 5,000
characters (tested).

## Which rules win

1. **What Josh says in the session.**
2. **The project's own rules**: its instruction files, named in `workflow.rules` in
   `.claude/mendix-project.json` (default `CLAUDE.md`).
3. **The project's settings**: the rest of `.claude/mendix-project.json`.
4. **The suite's defaults**: its skills, gates and this core.

Josh's global instructions apply everywhere beside these, and the suite never overrides them.
When the suite and a project disagree, follow the project and say so once.

## The safety floor

These hold in every project. A project's rules can make them stricter, never looser. Only a named
setting below loosens one, or Josh's word for that session only.

- **Destructive git needs Josh's OK** (reset, checkout, restore, clean, stash, switch). No setting
  loosens this.
- **A restore point is made before every model write.** No setting loosens this.
- **A session can't finish while something it wrote hasn't passed the error check.** No setting
  loosens this.
- **Review agents can't write.** No setting loosens this.
- **The command line never writes the model** (mxcli, mx). No setting loosens this.
- **Claude never calls `vc_commit` or `vc_push` on the Studio Pro connection directly.** Commits and
  pushes of the app go through the `version-control` skill (`vc.mjs`) or a hands-off run's `commit.mjs`.
  Named exception: `autonomous.commitVia: "studio-pro"`, which has a hands-off run's `commit.mjs` commit
  and push through Studio Pro's own Version Control instead of git.
- **Before the first model write, the connection is proven to be this checkout's app, and the
  checkout is proven current.**

Run in the workspace, `node "<suite>/lib/settings.mjs" floor` lists the floor and the exceptions
the project has in effect (`<suite>` is the mendix-agentic plugin's folder; `--workspace <dir>` names
another workspace).

## Working in the app

- **Open Studio Pro only when the work needs it**: a model read or write, running the app, or an
  answer only the live app has. Not for planning, docs or git. Start it as soon as that is clear
  (a Gate 1 that reads the model, an approved plan that changes it) with session start's launch command.
- **Before the first Studio Pro connection call of a session**, a read included, read
  `mendix://studio-pro/system-prompt` (`ReadMcpResourceTool`, server `mendix`) if the server
  offers it. The server requires it.
- **Before the first Studio Pro write of a session**, read `mendix-agentic:studio-pro-authoring`
  (front page only), then the one chapter for the change in hand. A project marked
  `conventions: "starter"` follows the starter's house style: its chapter is
  `reference/starter-house-style.md`, and session start says so.
- **Git in the Mendix checkout only looks.** Commit, push, pull or branch via
  `mendix-agentic:version-control` (commit, push and pull any time; switch or new branch when Josh asks).
  Model files are never edited directly; every change goes over the connection.
- **Read the live model, not the files**, and say which you used.
- **A timeout is not a failure.** A write that times out can still land: re-read and classify,
  never re-send blindly.
- **Undo doesn't undo a connection write.** Reverting to a restore point is Josh's step, with
  Studio Pro closed.

## How work runs

Work that changes something enters at Gate 1. The six gates are numbered the same in
every project, each run by its skill (`mendix-agentic:gate-1-understand` to `gate-6-summary`):
1 Understand (one page: summary, design, questions), 2 Plan, 3 Build, 4 Review, 5 Prove,
6 Summary. Understand, Plan and Summary stop for Josh's approval; Build stops only for his
review-level pick, then Review and Prove run on. "Auto-approve" with Gate 1's approval lets the
plan and review level through, unless the plan finds something Gate 1 never mentioned
(`gate-2-plan`). A project can leave out only the plan stop (`workflow.skip`); session start says so.

- Don't skip a step or start the next one while waiting. Josh can opt out ("skip
  gates", "just do it", or naming a step) and work starts there. Questions stop at Gate 1: if
  nothing needs changing, the explanation is the answer.
- While building, write to Josh only as `# Questions` (blocked on his decision), `# Next Steps`
  (blocked on anything else) or one finished line.
- Subagents never launch subagents. Reviewers are read-only; builders write only the documents
  their segment owns and finish on a clean error check.
- Parking mid-ticket: `mendix-agentic:handoff` writes the plan's Status; a new session resumes
  from it.

## Working style

- **Quiet mode is the default.** No running commentary while working; finish with what changed
  and the next steps. Gate deliverables still go out in full.
- **One piece of work per session, usually.** A batch of small untracked tasks can share one;
  suggest a fresh session when the subject changes.
  After two failed corrections, restart with what was learned.
