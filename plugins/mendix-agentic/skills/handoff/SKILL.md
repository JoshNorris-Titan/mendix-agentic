---
name: handoff
description: Park unfinished work in a mendix-agentic workspace so the next session can pick it up without Josh retelling it — writes the current state into the ticket's plan file Status section (role reached, done, next, waiting on Josh) and says how to resume. Use when Josh says "/handoff", "park this", "we'll pick this up later", before a /clear mid-ticket, or when a session is ending with work in progress.
---

# Handoff — park work for the next session

1. **Find the plan file**: `work/plans/<TICKET>.md`. If the work never reached the Solution Architect, create one
   from the `solution-architect` template with what is known (at least the approved summary, its criteria and the
   documents touched so far).
2. **Rewrite its Status section** (replace, don't append):
   - **Role reached** and whether it was approved.
   - **Done**: documents built and checked, with their error-check result.
   - **In flight**: anything written but not yet checked (the hooks' ledger lists them; run
     `ped_check_errors` on them first if you can).
   - **Next**: the very next action, specific enough to start on without rereading the
     conversation.
   - **Waiting on Josh**: decisions or Studio Pro steps, if any.
   - **Date**.
3. **Tell Josh** in two lines: where the note is, and that a new session resumes with
   "pick up <TICKET>".

When a session starts and a plan file has a Status that is not "done", mention it once.
