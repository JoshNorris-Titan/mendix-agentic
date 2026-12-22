# The Project Manager's page

Built by `scripts/build-page.mjs` from `work/project-manager/<TICKET>.json`. The same JSON and the same
`.html` are rewritten until Josh approves; the JSON is the record every later role reads.

```
node "<suite>/skills/project-manager/scripts/build-page.mjs" work/project-manager/<TICKET>.json work/project-manager/<TICKET>.html
```

It prints `passed` / `failed` / `note` lines and exits 1 when the JSON is unusable.

## The JSON

```json
{
  "ticket": "TT-812",
  "title": "People can find inactive customers and switch one off themselves",
  "kind": "Feature",                       // "Bug" or "Feature", optionally with a few plain words after
  "round": 1,
  "summary": ["paragraph", "paragraph"],   // the core rules: plain language, zero technical detail
  "moved": "…",                            // "Where my reading has moved", only when it has
  "criteria": ["…", "…"],                  // what "done" means, one plain line each; at least one
  "screenChanges": true,                   // does the work change what a user sees? true sends it to the Designer
  "designLevel": 2,                        // 1 to 4, Josh's pick in chat; only when screenChanges is true
  "outside": ["…"],                        // what changes outside the workspace (cloud settings, other systems); omit if nothing
  "settled": [{ "topic": "Who", "answer": "Administrators and sales managers" }],
  "questions": [{
    "id": "Q1", "text": "Who may switch a customer off?", "why": "…",
    "options": [{ "label": "Administrators and sales managers", "recommended": true, "detail": "…" }, { "label": "…" }]
  }],
  "offerApproval": false,                  // optional: hides the approval choice, which otherwise always shows
  "approval": { "answer": "approved", "round": 1, "at": "2026-11-13T17:40:00Z" }   // Josh's recorded answer, set once he approves
}
```

- **`criteria`, `screenChanges`** are required. `designs` are refused: they go on the Designer's page.
- **Question ids** hold only letters, digits, `_` and `-`, and must be unique; an unnamed one is Q1, Q2…
  by position. A clash is refused, not renamed.
- **One line each**: criteria, question text and option labels hold no line breaks (a break could forge
  a line in the copied answers). Option labels are unique within a question.
- Every question needs exactly one `"recommended": true` option; the page preselects and labels it, and
  adds "Not sure, ticket it" and a comment box. Don't list "Not sure, ticket it" yourself.
- **The approval choice** shows beside open questions too, so one reply can carry both. It is preselected
  as "Approved, with the answers above" ("Approved" when nothing is open), with "Not yet, see my comment".
- **`approval`** is `{ "answer": "approved", "round", "at" }`: `round` the round Josh approved in, no later than
  the page's `round`; `at` an ISO date (`2026-11-13` or `2026-11-13T17:40:00Z`). It counts only when its
  round is the page's latest: take it out when you raise `round`. One left from an earlier round is ignored with a
  note, and the page asks again. Any other shape is refused, and so is an approval while a question is still
  listed: move the answered ones to `settled` first. With it set, the page shows the approval instead of
  the choice.
- **Copy answers** copies every pick, comment and note as plain text, starting
  `<TICKET> Project Manager round <n> answers`; when the clipboard is blocked it shows the text selected in
  a box for Ctrl+C.
