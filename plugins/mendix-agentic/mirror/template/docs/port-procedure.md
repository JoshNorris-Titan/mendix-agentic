# Porting a page change from the mirror

**Read this before running `npm run port`.** It is the page-structure procedure for **the build
step (build in the model; the suite's Gate 4)**, after Josh approved the mirror build in the mirror
step (the suite's Gate 3). The steps themselves are the suite's (its core and gate skills); call
each by this project's name for it (`workflow.steps` in `.claude/mendix-project.json`, printed at
session start), and the project's own rules (the files `workflow.rules` names) win over this file.

**By Studio Pro version** (`studioProVersion` in `.claude/mendix-project.json`). This procedure was
written on **11.12.2**. There, and on any version not named here or with none set, treat a write
as unsaved until Josh's Ctrl+S, and don't count on it either way: the evidence is mixed (Titan
Time's 11.12.2 writes waited for Ctrl+S, the WebCoQuote proof copy's reached disk without it;
SPB-191 re-tests). On **11.12.6 and 11.15** a write is on disk at once: there is no Ctrl+S step,
so a bad write is saved immediately. On 11.15 (starter, 2026-10-22) the port's read side (dry
run, pre-flight, plan) was run on the POC and works; **`--apply` has NOT been run on 11.15**
(unverified there). On every version the port is a Node script, so the suite's write hooks see it
only as a shell command. Since SPB-151 they recognise `--apply`: a
restore point and the first-write checks (which app, checkout current) run before it, and the page
is held by the error gate, once the command has run, until `ped_check_errors` on it comes back
clean (the port's own check doesn't count). Each port in one command counts when its page is written
out, also inside `bash -c`, `powershell -Command`, `cmd /c`, `eval` or behind `timeout`, `sudo`, `if …
then`. **Run one port per page, in the foreground, with the page's `Module.Page` name written out.**
Refused before anything is sent: a page given by a variable, a loop or `xargs` (the suite can't tell
which page it is); a port in the background (`&`, `Start-Job`, `Start-Process` without `-Wait`, a
background tool call), because the turn could go on before the write lands; `MIRROR_WORKSPACE` or
`MIRROR_CHECKOUT` pointing elsewhere. The preflight also refuses a page it can't qualify (give
`Module.Page`, or a page the mirror has pulled) and a `--port` other than `mcpPort`. The naming check does not see a port's
widget names. After an `--apply`, run `ped_check_errors` on the page yourself (its argument shape
depends on the version: the suite's `studio-pro-authoring` skill, `reference/expressions-and-errors.md`),
and say in the report that the write went through `npm run port`.

Two rules from this procedure are also in the suite's core, given to every session, because they govern **your** behaviour rather
than the tool's, and a session that never opens this file still has to obey them: **a
`Request timed out` is not a failure — never re-send the write**, and **never Ctrl+Z a port.** Both
are restated below in full.

**Page structure is ported by `npm run port`, never by hand** and never by a `pg_patch_page` call
you shaped yourself. It exists because several ways a page write can go wrong are **silent**: the
tool returns *patched successfully* and `ped_check_errors` stays clean while data is gone.

## The whole procedure, run from `ui\`

0. **The page must have a `.tsx` before you can port an edit.** Since 2026-09-19 most mirrored pages
   have **none**: a page with no file is INTERPRETED, rendered from `fixtures/model/<Page>.json` by
   `src/pages/render.tsx`. `npm run port -- <Page>` refuses one outright — at the command line,
   before it reads the model or builds anything — with:

   ```
   <Page> is interpreted: it has no src/pages/*.tsx, so there is no page edit to port. `npm run materialize -- <Page> --why "<reason>"` gives it one; `--no-tsx` ports the live page unchanged.
   ```
   (printed as one line, followed by the usage block; `translator/port/cli.ts`.)

   Exit 2, nothing sent. **This is a sixth refusal and it is NOT one of the five pre-flight refusals
   in step 3** — those five are unchanged and still fire later, on the page that was read. (It was
   added after the original manual was written, which said "the five pre-flight refusals".)
   Three ways past it, and only three:

   - **`npm run materialize -- <Page> --why "<reason>"`** — the first step of a page edit in the mirror step, and the
     answer whenever there is an edit to port. It writes `seed(fixtures/model/<Page>.json)` byte for
     byte, so the page renders identically before and after; the edit goes in that file, `port`
     carries it into the model, and `npm run dematerialize -- <Page>` takes the file away again once
     the port has landed and the page has been re-seeded.
   - **`--no-tsx`** — an IDENTITY port: the request is the page exactly as it was read, with no file
     involved at all. It proves the read/emit round trip writes nothing. It is **not** a way to port
     an edit, because it contains none.
   - **`--tsx <file>`** — port that TSX instead of the registry page's, which also satisfies the
     check.

   Why the refusal exists: seeding an interpreted page's fixture and sending *that* would push the
   fixture's idea of the page back at a model that may have moved since the pull — a silent write of
   stale structure, which is the failure class this whole procedure exists to prevent.

1. **Dry run first, always.** `npm run port -- <Page>` reads the page live, builds the exact request
   it would send, runs the pre-flight, and stops — writing `out/ports/<Page>-<runId>/plan.json` and
   `ledger.json`. Read the plan, including its warnings. Nothing has touched the model yet.
   `--fresh <file>` runs the same against a saved `pg_read_page` with no Studio Pro (dry runs only).
2. **Three modes.** **No-op**: an edit that changes nothing in the model (an identity port, or a TSX
   that differs from the read only in design-property key order) sends nothing: no request, zero
   ops, status `no-change`, even with `--apply`. **Op-by-op** is the default for edits it can
   express; it sends only the ops of the edit and never touches the key order of a design-property
   map it was not asked to change (a new key is appended last). **Whole-page root replace** is the
   sanctioned escape hatch for everything op-by-op refuses (a sibling reorder, a change inside a
   Gallery / ListView item template, a Data Grid 2 column reorder). `--mode auto` is the default and
   means op-by-op first, root replace only when op-by-op refuses; `--mode op-by-op` /
   `--mode root-replace` force one. **A root replace is refused when the page holds design-property
   maps that are not in sorted order** (Studio Pro re-sorts them on a whole-page write, which
   reorders the widgets' compiled classes and means MCP can no longer revert the page exactly): the
   refusal names the widgets. `--allow-normalize` accepts it: the maps are sent sorted and each is
   reported as W2. (Measured on 11.12.2; whether 11.15 still re-sorts on a whole-page write is
   unverified.)
3. **Five pre-flight refusals. A refusal is the answer, not an obstacle** — it never falls back
   silently, and you do not work around it:
   a. the page must round-trip (`emit(seed(fresh)) === fresh`) against a read taken *just* before;
   b. no duplicate widget name on the emitted page — Studio Pro accepts a duplicate and silently
      renames the **original**, so anything referencing that name rebinds to the clone;
   c. every `PageVariable.widget` and `listenTarget` must name a widget that still exists — a rename
      carries all its references in the same write, or the page is left with dangling ones;
   d. every design property and option must exist in the theme, and for a **root replace** their
      keys must be **sorted** (Studio Pro re-sorts them on write, which reorders the compiled
      classes): the port sends the page in the model's own order, so an unsorted map is a refusal
      unless `--allow-normalize`;
   e. **no pluggable-widget property keyed `type` at a non-default value.** See the hard rule below.
4. **`--apply` needs the gate open**, and says so: `--apply --i-have-a-gate --instance "<app name>"`
   (the `name` in `.claude/mendix-project.json`). It is a model write like any other: it runs only
   in the build step, on the go-ahead that opens it (Josh's approval of the mirror build); the app
   is proven by its module set before anything is sent.
5. **A `Request timed out` is NOT a failure.** The MCP server gives up at 30 s; the write lands
   anyway (a 291 KB page takes ~50 s), and because Studio Pro serves one request at a time the next
   read blocks until it is done. `port` re-reads and **classifies** the page EDITED / ORIGINAL /
   NEITHER. Never re-send a write because it timed out.
6. **Post-write verification is required.** EDITED must hold, modulo exactly the two known
   normalizations, each of which is **reported**, not swallowed. Anything else is a failure. **Any
   `ped_check_errors` entry that was not there before is a failure.**
7. **On failure, revert — and never with Ctrl+Z.** Studio Pro's undo does not touch an MCP write
   (proven: the page stayed edited through Ctrl+Z and Ctrl+Y). `port` root-replaces the ledger's
   whole-page before-value and re-verifies; when that is not byte-exact, the exact revert is
   **git**, and that is Josh's step (the suite's core: undo doesn't undo a connection write): Studio Pro closed, the
   page's `.mxunit` restored, reopened. Claude never runs git in the checkout.
8. **The ledger is coarser for a root replace**, deliberately: the whole page's before-value as one
   entry — the revert artifact — instead of one entry per changed property. Safer to undo, and a
   real loss of audit granularity. Say so when you report the port.

## What cannot be ported at all

**A widget of a type the page does not carry yet needs a donor** (2026-09-23): `--donor
<Module.Page>` (repeatable) lends another page's live `pg_read_page` shape for that first widget,
under the same guards a sibling template passes — a donor candidate that would copy a model value
the TSX does not say is skipped, and refused when none is clean. Two refinements travel with it,
each printed as a warning: a prop whose key the chosen shape lacks (`pg_read_page` omits an empty
property) gets its HOLE grafted from another proven widget of the type; and a key the shape has but
the TSX does not give is excused only when another widget of the type in the model lacks it too, or
it is on the observed-drop list (`edit.ts` → `KNOWN_OMITTED`). Post-write verification still
decides every port. Name donors that match the new widget's configuration (an enumeration combo box
wants an enumeration one).

**Some edits are built by hand in Studio Pro:** adding or removing a Data Grid 2 column (or any
pluggable-widget list item), and adding an `<Unmodelled>` widget. `port` refuses these before it writes. Property-level work — class, design
properties, captions, visibility — and structural moves and reorders port cleanly.

## The hard rule (W3) — one page is refused for every MCP write

A page holding a pluggable-widget property keyed `type` at a non-default value **cannot be written
at all**. Any write *anywhere on that page* — root replace, op-by-op, even an op on an unrelated
widget — silently resets `type` to the widget's default and **drops the now-hidden properties with
it**, while reporting success and leaving `ped_check_errors` clean. Worse, **the repair write
destroys it again**: restoring the saved before-value is itself a write. Over MCP such a page cannot
be fixed, only by git. So the whole page is refused, and the change is made **by hand in Studio
Pro**. `port` derives the affected pages from each widget's `.mpk` on every run, so trust its
refusal. (The case seen so far was a progress bar with `type: "expression"`, on 11.12.2.)

## What the build step reports about the port

Written from this procedure's output, in the build step's decision report. `npm run port:report -- <Page>`
prints the first three from the page's latest run (`out/ports/<Page>-<runId>/`); the departures are
the session's to fill in:

- the port's **mode** (op-by-op or root replace) and why, and any warnings it raised;
- the **two sanctioned normalizations** if they fired — design-property key order (only possible
  with `--allow-normalize`; op-by-op and no-op never fire it), and a newly stored parameter mapping
  — and that a fired W6 means MCP can no longer revert this page exactly;
- that the ledger is coarser for a root replace (step 8);
- **deviations from what Josh approved in the mirror step** (the mirror build), one line each.

The suite ships no `npm run patch` command (it was an inspection tool built on a ledger script
outside the mirror). The library stays: `port/port.ts` imports
`patch/patch.ts`, so op-by-op *is* patch.
