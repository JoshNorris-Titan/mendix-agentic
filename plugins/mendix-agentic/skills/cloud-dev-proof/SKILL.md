---
name: cloud-dev-proof
description: After a mendix-agentic change is committed, pushed and deployed, prove it on the Mendix Cloud dev environment — wait (read-only, in the background) until dev runs a build of that commit or a later one, gather the evidence there in a set order (a recording, log lines, the startup unit-test results, a screenshot, a received email) and write it into one EVIDENCE.md a reviewer can be pointed at. Off unless the project sets cloud.proofOnDev. Use at the end of Gate 6 when that setting is on, or when Josh says "prove it on dev", "dev evidence", "check it on dev once it's deployed".
---

# Proof on cloud dev

**Off unless the project turns it on**: `"cloud": { "proofOnDev": true }` in
`.claude/mendix-project.json`. With it off, say so in one line and stop. It needs the read-only
token every cloud skill uses (`MENDIX_PAT`, only the `mx:deployment:read` scope; see
`check-logs`) and the app's `cloud.appId`.

The local checks (Gates 4 and 5) prove the change on this machine. This proves it where people
will use it, after the build that carries it is deployed, with evidence a reviewer can check
without taking anyone's word for it. Some changes have nothing to film locally at all (a startup
repair, a background job, an email); for them this is the only proof.

**The dev environment** is `cloud.environments.dev` in `.claude/mendix-project.json`, else the
one named `Development`. Never Production, Acceptance or the local run.

## 1. Wait for the deploy, and prove it

Start the wait **in the background** (it can take a while; never sleep in the foreground):

```
node "${CLAUDE_PLUGIN_ROOT}/skills/release-runbook/scripts/cloud-read.mjs" wait --env <dev> --commit <pushed sha> [--timeout 3600]
```

It sends only GET requests. It ends when dev is **running** a build whose model version carries
that commit's short hash (`2.0.120.bcc18893`), or a later commit that contains it, and prints the
build. Exit 4 means it timed out: say what dev is running and stop, or start it again. If the
session may end first, leave a note naming the ticket, the commit and "dev proof pending".

## 2. Gather the evidence, in this order

Gather every kind that applies; the first ones are the strongest.

1. **A recording of the thing itself on dev**, when a person would see the change:
   `screen-demo` with `target: "deployed"` (its *A deployed environment* rules: the address and sign-in from
   `screenDemo.deployed`, look-only except the project's `changeAccounts`). Show the outcome, not just
   the button; where it needs data, make it with a change account. No `screenDemo.deployed.url` set:
   say so and go on.
2. **Dev's log.** `check-logs` (`fetch-logs.mjs --env <dev> --days 1 --out <scratchpad dir>`).
   Quote the exact line with its UTC timestamp: a migration's count, a startup step, an error
   that used to recur and now doesn't. Name the build that wrote it.
3. **Dev's own unit-test results at startup**, where the project runs its tests when dev starts
   (the log has a line per test). Quote the lines for this ticket's tests, from the build that
   carries them.
4. **A screenshot** of a screen in the state the change produces, signed in as a test account
   the project's rules allow (browser tools; Brave on the titan account). Name what to look at.
5. **A received email**, sent to a test address: Josh confirms what arrived. Say who confirmed it.

**Never manufacture evidence.** On dev, everyone else's data is shared and real: look, don't
change. Make data only through the test accounts the project's rules name, and only the way a
user would. No production reads for this.

## 3. Write the evidence file
`<screenDemo.dir>\<project>\<ticket>\EVIDENCE.md` (default `Desktop\artifacts\recordings`), the
folder `screen-demo` saves to, with screenshots and log excerpts beside it, referenced by relative path.
Open it for Josh. It is private, like the recordings: never attached or posted.

```
# <TICKET> — <plain title>
<Gate 1's plain-language wording>

**Checked on:** <dev environment>, build <model version> (commit <hash>), <date, UTC>

## Evidence
1. <what it shows, in plain words> — <the line, screenshot or video, quoted or linked>
2. …

## Not shown on dev
- <what dev cannot show, and what will (a check after the Production deploy, say)>
```

Plain language first, the technical line under it, no raw payloads. Anything that could not be
shown is said plainly under **Not shown on dev**, never left out.
