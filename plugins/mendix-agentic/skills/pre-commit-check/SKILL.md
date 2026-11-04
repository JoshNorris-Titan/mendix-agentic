---
name: pre-commit-check
description: The sweep before Josh commits a change from Studio Pro in a mendix-agentic app — establishes the change set from the live model, finds which unit tests in Core → 995 the change broke, left stale or never covered (and which tests are blind), which docs and model Documentation it made wrong, and whether a secret slipped into the model; then writes the missing and broken tests without asking, and the doc fixes Josh picks. Use at Gate 6 after the review's fixes, or when Josh says "pre-commit", "I'm about to commit", "ready to commit", "check before I commit", "is this ready", or asks which tests or docs a change needs.
---

# Pre-commit check

The last sweep before Josh commits from Studio Pro. Two questions about the work about to land,
then close the gaps:

1. **Which unit tests does this change invalidate, and which does it lack?**
2. **Which documents does it make wrong?**

Whether the change is *correct* is Gate 5's question; the reviewer has already answered it.
There are no end-to-end tests in the starter, and no mxcli: every model fact here comes from the
live model over the Studio Pro connection.

| | Step | Writes? | Detail |
|---|---|---|---|
| **0** | Establish the change set | no | `reference/change-set-and-tests.md` |
| **A** | Tests the change invalidated or lacks | no | `reference/change-set-and-tests.md` |
| **B** | Docs and Documentation the change made wrong | no | `reference/docs-and-secrets.md` |
| **S** | Secrets in constants, configurations, docs | no | `reference/docs-and-secrets.md` |
| **K** | Commits on the ticket's branch missing the ticket key | no | below |
| **D** | Write the missing and broken tests | **yes, without asking** | `reference/closing-gaps.md` |
| **E** | Write the doc fixes | **yes, only what Josh picks** | `reference/closing-gaps.md` |

**Find everything (0, A, B, S, K) before building anything (D, E).** Run D and E after Gate 5's
fixes are in; a test written for logic the review is about to change is wasted.

## Rules

- **Claude never commits.** On 11.15 the change is already saved; Josh reviews and commits it in
  Studio Pro. No `git add`, `commit` or `push` on the checkout (blocked anyway).
- **Checks A, B and S never write.** They name the test, document or setting, and the edit it
  needs. A **blocker** is said plainly: the commit should not go out until it is resolved.
- **D writes without asking; E writes only what Josh picks.** A doc gap he declines is a
  finding, not a failure.
- **Evidence, not claims.** Every check says which channel it used (live model, git, a script)
  and shows what came back. "No tests affected" is a finding only if the sweep ran.
- **No changelog.** Summarising the change is Gate 7's job.
- **No test that cannot fail, no doc that states nothing.** Declining a gap with a reason is a
  valid outcome; a green shell or a paragraph restating names is not.
- **No loosening an assertion to make a test pass.** A test that broke because the change is
  wrong goes back to Josh.

## K. Ticket key in commit messages

A later summary finds a ticket's changes by searching history for its key. When there is a
ticket, check the commits already on its branch. The script checks the branch the checkout is
on: if that isn't the ticket's branch, report "can't tell" rather than run it. It measures from
where the branch left `main` (or `master`); a branch cut from another branch needs
`--base <that branch>`.

```
node "${CLAUDE_PLUGIN_ROOT}/skills/pre-commit-check/scripts/commit-keys.mjs" --checkout <checkout> --key <KEY>
```

Quote its `COMMIT KEYS` line. Exit 1 lists each commit missing the key: a **warning** to Josh
(name the commits; rewording pushed history is his call, never Claude's), not a blocker. Exit 2
(on the base branch itself, no base found) is reported as "can't tell", with the reason. Then hand
him the message for the commit he is about to make, key first, in Gate 7's shape (one message:
if Gate 7 has already given it, point at that one).

## Running the tests

The app must be running with the change in it (on 11.15 it is saved, so a run picks it up):
`execute_handler` → `mendix_app` where `allowRunApp` allows, then

```
node "${CLAUDE_PLUGIN_ROOT}/skills/studio-pro-authoring/scripts/run-unit-tests.mjs" --mcp-port <port> --expect <new tests>
```

Quote its `TESTS`, `FAILED`, `DID NOT RUN` and `NOT DISCOVERED` lines. Never use the remote
API's `tests` count as evidence of discovery. If the Unit Testing module is not installed yet,
report **NOT RUN: no Unit Testing module** and say which tests would have been affected anyway.

## Output

One report in the shape in `reference/closing-gaps.md` → *Report*: change set, A, B, S, K, the
doc gaps for Josh to pick, tests written, docs written, then the bottom line (blockers, should
fix, noted, state). Plain language; no raw payloads.
