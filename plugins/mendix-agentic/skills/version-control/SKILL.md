---
name: version-control
description: Commit, push, pull, switch branch or create a branch in the project's Mendix checkout, only when Josh asks for it in his message, or (commits only) after he has said "commit as you go" in the session. Commit, push and pull press Studio Pro's own Version Control buttons, so the commit carries Studio Pro's metadata like one Josh makes himself. Switching and creating branches happen with Studio Pro closed. A hook refuses any step his latest message doesn't ask for; that message is the go-ahead, with no confirm box. Use when Josh says "commit", "commit and push", "push it", "pull", "update from the server", "switch to branch X", "make a branch for this" in a Mendix workspace. Never on Claude's own initiative, at the end of a gate, or as a side effect of other work, unless he has said "commit as you go" in this session.
---

# Version control in the Mendix checkout

Git in the checkout only looks: Claude never commits, pushes, pulls or changes branch there with plain git. The
suite doesn't refuse a plain `git commit` or `git push` (where the project allows the shell tools outright it runs
without a prompt), so this rule and the project's own `CLAUDE.md` are what hold. This skill is the one way in, and
only for the step Josh just asked for:

```
cd "<workspace>" && node "<suite>/skills/version-control/scripts/vc.mjs" <step> [...]
```

Run it in the session's own workspace (the folder with `.claude/mendix-project.json`): the hook's pass belongs to
the workspace the command runs in, and a session in a workspace may run version control only there.

| Josh says | Step | Needs |
| --- | --- | --- |
| "commit", "commit and push" | `commit -m "<message>"`: Studio Pro's Commit, then Commit and Push | Studio Pro open on the checkout, the branch on the server |
| "commit, pull and push" (server ahead) | `commit -m "<message>"`: Commit and combine (rebase, or merge if he says so), then push | as above |
| "push" (commits already made) | `push`: Studio Pro's Push | Studio Pro open |
| "pull", "update" | `pull`: Studio Pro's Pull | Studio Pro open |
| "pull and push" (commits on both sides) | `pull`: Pull, combine (rebase, or merge if he says so), then push | Studio Pro open |
| "switch to X" | `switch X` | Studio Pro closed, nothing uncommitted |
| "make a branch X" | `branch X`: creates X from the current branch, publishes it, switches to it | Studio Pro closed, nothing uncommitted |

- **Only the step he asked for.** The `guard-vc` hook reads his latest message and refuses a step it
  doesn't ask for. When it allows one, his message is the go-ahead: run it straight away, with no confirm box
  (SPB-245 took the Yes/No box out). `vc.mjs` prints what it's doing (project, branch, step, commit message);
  tell him that and how it ended. One step per command, run as
  `cd "<workspace>" && node "<suite>/skills/version-control/scripts/vc.mjs" <step> …` exactly: the hook's one-use pass is what
  lets `vc.mjs` run, so any other spelling of the path does nothing. For a switch or new branch, the branch
  (or its last part) has to be in his message. One message allows each step once: to do a step again, ask him.
- **"Commit as you go"** (SPB-292). Once Josh says it in a session ("commit as you go", "commit and push as
  you go", "commit each ticket as you go"), commit and push each finished piece of work there, after its
  review and checks, without asking again; the guard reads it from any message he typed earlier in the
  session, and a commit under it spends none of his asks. It covers `commit` only: push, pull, switch and new
  branch still need his ask, and so does a commit when the server has newer work (vc.mjs refuses; ask him for
  "commit, pull and push"). Only a plain request counts (a polite "can you commit as you go?" is one): not
  another question, a mention ("Purchasing uses commit as you go"), something reported ("I said: …"), a quote,
  or one with a catch ("commit as you go but not this one", "… don't push"). "Feel free to …" or "you may …"
  don't count; say the phrase itself. Any later message of his
  that holds off a commit or push ("don't commit this one yet", "stop pushing", "leave it uncommitted", "ask
  before you commit") ends it; he says it again to carry on. In his latest message, "hold this one", "leave it
  for now", "wait", "stop", "hang on" or "not yet" hold that turn too. It lasts for the session only. Helper agents and hands-off
  runs never get it.
- **A failed step that changed nothing doesn't use up his ask** (SPB-291). When Studio Pro's part fails and
  nothing moved (no commit, nothing reached the server, no rebase or merge left open, no clash backed out),
  his ask still stands: put right what stopped it (say, stop the local app) and run the step again. When it
  got part way, when Studio Pro's Commit window closed with no commit (which is what his Cancel looks like),
  or when the failure may not be over (a window still open, a wait that ran out), the ask is spent: tell him
  what happened.
- **A branch he names must be the one checked out.** Commit, push and pull act on the current branch only. If his
  message names another ("commit to main" while on a ticket branch), `vc.mjs` refuses: tell him which branch the
  checkout is on; switching is its own step.
- **The commit message:** his words if he gave them; otherwise the ticket key first, then a plain line
  about what changed in the app. The project's `outward.forbid` words are refused; a project's own
  rules on outward wording (no mention of tooling or Claude) apply too.
- **No agent files ship.** Studio Pro's Commit takes every change on disk, so a commit is refused while an
  agent file (CLAUDE.md, .claude, .mcp.json, .ai-context …) is among the checkout's changes, unless the
  project keeps it there (`keepInCheckout`).
- **Commit pushes too.** Studio Pro's Commit and Push is one button. Say so when you tell him what it did.
- **When the server has moved on** (SPB-243), Studio Pro has to combine its work with Josh's. That runs only
  when his message covers the whole round: `commit` when it also asks to pull ("commit, pull and push"),
  `pull` with commits on both sides when it also asks to push. It's a rebase unless his message says
  "merge" (and not "rebase"); the guard puts the choice in its pass, never a flag. `vc.mjs` prints the
  round and the choice, then Studio Pro commits, combines and pushes, and `vc.mjs` checks the branch is level
  with the server. If his message doesn't cover the round, the step is refused with what to ask him.
- **A clash** (both sides changed the same thing): Studio Pro's combine is aborted, the files are as they
  were, nothing is pushed, and the clashing files are named. A commit the step made stays as a local commit:
  never commit it again. Tell Josh; he settles a clash in Studio Pro (Pull, pick, resolve, push).
- **A pull that would combine refuses uncommitted changes**: ask for the whole round ("commit, pull and push").
  If a refusal says a rebase or merge is STILL OPEN, do nothing else in the checkout; Josh settles it in Studio Pro.
- **Only through `vc.mjs`.** Running Studio Pro's scripts (`sp-merge.ps1`, `sp-commit.ps1`) yourself is
  refused outside a hands-off run.
- **Studio Pro open or closed:** ask Josh to open or close it (`open-studio-pro` opens it). Don't kill
  Studio Pro to make a step possible.
- **A Sign In box** means Studio Pro has no saved sign-in for the server: only Josh can answer it, once,
  with "Keep me signed in". The step fails and says so. If the commit was made, only the push is missing:
  ask again with `push`, never commit twice.
- **After a switch or a new branch**, Studio Pro opens on the new branch. Nothing is committed.
- Destructive git is never this skill's: `git reset`, `checkout`, `restore`, `clean`, `stash` and `switch` wait
  for Josh's approval at Claude Code's prompt (the project's permission ask rules, which the upgrade adds), and are
  refused where nobody can approve; a force push is never made. A branch change in the checkout goes through
  `switch` / `new branch` here, not raw git.
