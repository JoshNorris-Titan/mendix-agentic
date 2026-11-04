# mendix-agentic: the core

The always-true rules of the suite in every project. SPB-109 wrote the two sections below; SPB-111
puts this file in front of every session and adds the rest of the core. Keep it under 5,000
characters (a test holds it there).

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

- **Destructive git commands are refused.** No setting loosens this.
- **A restore point is made before every model write.** No setting loosens this.
- **A session can't finish while something it wrote hasn't passed the error check.** No setting
  loosens this.
- **Review agents can't write.** No setting loosens this.
- **No commit or push through the Studio Pro connection.** Named exception:
  `autonomous.commitVia: "studio-pro"`, which lets a hands-off run commit and push the app through
  Studio Pro's own Version Control. Claude still never commits over the connection.
- **Before the first model write, the connection is proven to be this checkout's app, and the
  checkout is proven current.** Named exception: `preflight.enabled: false`. Session start then
  says once that the checks are off; check by hand before writing.

Run in the workspace, `node "<suite>/lib/settings.mjs" floor` lists the floor and the exceptions
the project has in effect (`<suite>` is the mendix-agentic plugin's folder; `--workspace <dir>` names
another workspace).
