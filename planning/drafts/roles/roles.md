# Draft: the seven role descriptions (SPB-248, SPB-249)

Drafts only. Each becomes the `description` of that role's skill, so it has to say what the role does and which words start it.

**project-manager** — The first role in the mendix-agentic workflow. Before anything is touched, say back what the work will change in plain language with zero technical detail, write the acceptance criteria the same way, and ask the open questions, all on one local page rebuilt from Josh's answers until he approves. When a screen changes, that page also asks the design level. Use when a piece of work starts (a ticket key, "take my next ticket", a change described in prose, a bug report), or when Josh says "project manager" or "gate 1".

**ui-ux-designer** — The second role, only when the work changes what a user sees. Once the Project Manager is approved, draw the part of the screen that changes, true to the running app, at the level Josh picked, on its own local page, and rework it from his notes until he approves. Use after the Project Manager's approval, or when Josh says "designer", "design it" or "show me the design".

**solution-architect** — Writes the technical plan to a file: requirements, what gets touched, approach, decisions, risks, how each acceptance criterion will be checked, and the review level. Risky plans get a fresh critique first. Stops for Josh, or goes on when he said "auto-approve" and nothing new turned up. Use once the Project Manager (and the Designer, when a screen changes) is approved, or when Josh says "architect", "plan it" or "gate 2".

**developer** — Builds the approved plan and design in the app, reports every choice the build forced, speaks only when blocked, and recommends a review level from what was built. Use once the plan is approved, or when Josh says "developer", "build it" or "gate 3".

**code-reviewer** — Has reviewers with none of the build's context check the change against the ticket and the approved criteria, then fixes or refutes every finding with evidence. Use when the build is done, or when Josh says "code reviewer", "review it", "gate 4" or a review level.

**qa-tester** — Proves the change works: a result against each acceptance criterion, the error check, the unit tests, each changed screen beside the approved design, and a recorded demo. Says plainly what wasn't run. Use once the review's fixes are in, or when Josh says "QA", "test it", "prove it" or "gate 5".

**release-manager** — Writes the ticket summary, deploy checklist and commit message, checks them against what really changed, and posts only the exact text Josh approves. Also answers "what changed for <ticket>". Use after QA, or when Josh says "release manager", "summarise it" or "gate 6".

## Check when building

- `code-reviewer` sits close to the built-in `code-review` skill, and Josh's global rule for that one. Test that "review it" in a Mendix workspace starts the right one.
- "gate 1" starts the Project Manager only. The Designer is never started by it.
