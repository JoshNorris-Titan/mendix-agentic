# Brief: sort mirror engine differences (read-only)

You are sorting files where a project's UI mirror differs from the suite's mirror engine template. Read only;
do not edit, create or delete anything except your one output file. Do not launch subagents.

Paths
- Suite template (the "suite" side): C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\mirror\template
  Its maintainer notes: template\EXTRACTION.md. Its history: `git log -- plugins/mendix-agentic/mirror/template mirror-template plugins/mendix-starter/scaffold-mirror/template` in C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic.
- Projects (each a git repo; the working tree is the "project" side; uncommitted changes count):
  - tt = Titan Time: C:\Users\Josh\Mendix\Titan Time\ui. Starting point: commit b59a2b5 (the template was extracted from this repo just after it, 2026-10-22, made app-generic and moved to Studio Pro 11.15.0). Project change = `git diff b59a2b5 -- <file>` plus working tree.
  - wq = WebCoQuote: C:\Users\Josh\Mendix\WebCoQuote\ui. Starting point: commit a8db79c (scaffolded 2026-10-09 from Titan Time's mirror engine of that date, i.e. older than the extraction). Project change = `git diff a8db79c -- <file>` plus working tree. WebCoQuote has a confidentiality rule: its mirror must not carry Titan Time's names, so it rewrote Titan examples in comments to neutral ones.
  - am = Ameristar Orion X: C:\Users\Josh\Mendix\Ameristar Orion X\mirror. Starting point: commit 103d796 (generated from the template 2026-10-22). Uncommitted changes count.
  - bf = Brookfield: C:\Users\Josh\code\JoshNorris-Titan\Brookfield\mirror. No usable starting commit; compare with the suite's file and the template's history.
- Studio Pro versions: tt 11.12.2, wq 11.12.0, am and bf per their package.json; the suite's engine targets 11.15.0.

Your work list: the TSV named in your prompt (project, file, lines added/removed since that project's starting point; `null` = the file did not exist at the starting point).

For each row, read the project's change since its starting point AND the project's file against the suite's file.
Decide one call:
- "suite": a general improvement or fix any project should get; it goes into the suite's template (made app-generic: no app names, module names, page names in code or comments).
- "project": the project's own (app-specific behaviour, names, settings). Say where it should live instead: a setting in .claude/mendix-project.json read by src/config.ts, a behaviour override in src/flows/overrides/, a proposed page, DIVERGENCES.md, or a project-only file the suite does not ship. If the engine needs a hook or switch so the project can carry it, say so.
- "drop": the project's version is superseded; take the suite's file (e.g. the suite already has the same fix, or a better one; or the change is only comment wording / renaming that the suite's generic text already covers).
A file can need two calls (part suite, part project): then give two rows for it with the same file and project.
When the same file differs in several projects, judge each row on its own, but note if two projects made the same change.

Output: write a JSON array to the output path named in your prompt, one object per row:
{ "project": "tt|wq|am|bf", "file": "...", "call": "suite|project|drop",
  "plain": true|false,          // true when the call is obvious (renames, comment wording, suite already has it); false when Josh should look
  "what": "one plain sentence: what the project's change does, for someone who does not read code",
  "reason": "one plain sentence: why this call",
  "where": "for project rows: where it goes; else empty",
  "merge": "for suite rows: exactly what to bring into the template (functions/hunks, adapted how); else empty",
  "risk": "anything that could break: Studio Pro version dependence (11.12 vs 11.15), a test that would change, a conflict with a newer suite change in the same lines; else empty" }
No jargon in "what" and "reason". Technical detail goes in "merge" and "risk".
Finally reply with: counts per call, the rows with plain=false (one line each), and anything outside your list that the sort should know.
