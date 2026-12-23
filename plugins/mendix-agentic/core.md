# mendix-agentic: the core

The suite's always-true rules, given to every session at start; the detail is in its skills.
Keep this under 5,000 characters (tested).

## Which rules win

1. **What Josh says in the session.**
2. **The project's own rules**: its instruction files, named in `workflow.rules` in
   `.claude/mendix-project.json` (default `CLAUDE.md`).
3. **The project's settings**: the rest of `.claude/mendix-project.json`.
4. **The suite's defaults**: its skills, roles and this core.

Josh's global instructions apply everywhere too; the suite never overrides them.
When the suite and a project disagree, follow the project and say so once.

## The safety floor

A project's rules can make these stricter, never looser. Only a named setting below loosens one, or Josh's
word for that session. The first four have no such setting.

- **Destructive git needs Josh's OK** (reset, checkout, restore, clean, stash, switch).
- **A restore point is made before every model write.**
- **A session can't finish while something it wrote hasn't passed the error check.**
- **Review agents can't write.**
- **mxcli never writes the model.** No setting loosens it. Mendix's `mx` may (app shut)
- **Claude calls `vc_commit` / `vc_push` directly only on 11.17+, after the suite's checks.** Elsewhere
  (11.12, 11.15, a hands-off run, a subagent) commits go through `vc.mjs` or the run's `commit.mjs`.
  Named exception: `autonomous.commitVia: "studio-pro"`, which has a hands-off run's `commit.mjs` commit
  and push through Studio Pro's own Version Control instead of git.
- **The Mendix Portal is changed only through `portal-access`**, for this app only, shown first; Production,
  lost data and people's access wait for Josh's yes. A hands-off run only looks.
- **Before the first model write, the connection is proven to be this checkout's app, and the
  checkout is proven current.**

`node "<suite>/lib/settings.mjs" floor` lists the floor and this project's exceptions (`<suite>`: this plugin's folder).

## Working in the app

- **Open Studio Pro only when the work needs it** (a model read or write, running the app), not for
  planning, docs or git. Start it as soon as that is clear (session start's command, else `/open-studio-pro`).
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

Work that changes something goes through seven roles, each a skill (`mendix-agentic:project-manager`, ...):

- **Project Manager**: summary, acceptance criteria, questions. Stops for Josh.
- **UI/UX Designer**: the design, only when a screen changes. Stops for Josh.
- **Solution Architect**: the plan. Stops for Josh.
- **Developer**: builds. Stops only for his review-level pick.
- **Code Reviewer**, **QA Tester**: run on.
- **Release Manager**: the summary. Stops for Josh.

A project can leave out only the plan stop (`workflow.skip`); session start says so.

**Old names, also in a project's rules:** Gate 1 = Project Manager then Designer, 2 = Architect,
3 = Developer, 4 = Code Reviewer, 5 = QA, 6 = Release Manager. "Gate 1" starts the Project Manager.

- Don't skip a role or start the next while waiting. Josh can opt out ("just do it", or naming a role). If nothing needs changing, the Project Manager's explanation is the answer.
- While building, write to Josh only as `# Questions` (blocked on his decision), `# Next Steps`
  (blocked on anything else) or one finished line.
- Subagents never launch subagents. Reviewers are read-only; builders write only the documents
  their segment owns and finish on a clean error check.
- Parking mid-ticket: `mendix-agentic:handoff` writes the plan's Status; a new session resumes
  from it.

## Working style

- **Quiet mode is the default.** No running commentary while working; finish with what changed
  and the next steps. Each role's deliverable still goes out in full.
- **One piece of work per session, usually.** A batch of small untracked tasks can share one;
  suggest a fresh session when the subject changes.
  After two failed corrections, restart with what was learned.
