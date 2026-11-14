# The Gate 1 page

Built by `scripts/build-gate1-page.mjs` from `work/gate-1/<TICKET>.json`. The same JSON and the same
`.html` are rewritten every round until Josh approves; the JSON is the record Gate 2 and the prove
step read.

```
node "<suite>/skills/gate-1-understand/scripts/build-gate1-page.mjs" work/gate-1/<TICKET>.json work/gate-1/<TICKET>.html \
     --theme work/gate-1/theme.css [--css <a pluggable widget's .css>]... --web "<checkout>/deployment/web"
```

- `--theme`: the CSS `compile-theme.mjs` wrote (required when the page has a design).
- `--css`: more CSS after the theme. A pluggable widget keeps its own styles beside it, e.g.
  `<checkout>/deployment/web/widgets/com/mendix/widget/web/combobox/Combobox.css`; add one for each
  such widget a design uses. Data grid 2 and the other data widgets are in the compiled theme.
- `--web`: folder(s) the theme's `url()`s resolve against, normally the checkout's `deployment/web`
  (it exists once the app has run). Fonts and images under 200 KB found there are inlined, so the
  page looks right off disk. Fonts keep normal-style weights 300–700 unless `--all-fonts`.
- It prints `passed` / `failed` / `note` lines and exits 1 when the JSON is unusable. Notes name
  classes the theme does not style (expected for some Mendix structural classes; a made-up class
  needs the design's `css`), a design with nothing marked as changed, and theme files not found.

## The JSON

```json
{
  "ticket": "TT-812",
  "title": "People can find inactive customers and switch one off themselves",
  "kind": "Feature",                       // "Bug" or "Feature", optionally with a few plain words after
  "round": 1,
  "summary": ["paragraph", "paragraph"],   // the core rules: plain language, zero technical detail
  "moved": "…",                            // "Where my reading has moved", only when it has
  "outside": ["…"],                        // what changes outside the workspace (cloud settings, other systems); omit if nothing
  "settled": [{ "topic": "Who", "answer": "Administrators and sales managers" }],  // from round 2
  "designNote": "…",                       // optional line above the designs
  "designs": [{
    "id": "A", "title": "A status filter on the list", "summary": "…", "recommended": true,
    "good": ["…"], "watchOut": ["…"],      // plain words; optional
    "frame": { "width": 1024, "pageClass": "layout-atlas layout-atlas-responsive-default", "minHeight": 420 },
    "markup": "<div class='mx-name-…'>…</div>",
    "script": "…body of function(root)…",
    "css": ""                              // only classes the build would add to the theme module
  }],
  "questions": [{
    "id": "Q1", "text": "Who may switch a customer off?", "why": "…",
    "options": [{ "label": "Administrators and sales managers", "recommended": true, "detail": "…" }, { "label": "…" }]
  }],
  "offerApproval": false,                  // optional; by default the approval choice shows exactly when nothing is open
  "approval": { "answer": "approved", "round": 3, "at": "2026-11-13T17:40:00Z" }   // Josh's recorded answer, set once he approves
}
```

- **Ids** (designs and questions) hold only letters, digits, `_` and `-`, and must be unique. An
  unnamed design is A, B, C… by position; an unnamed question is Q1, Q2… by position. A clash is
  refused, not renamed. A given id must be a string. `designs` and `questions` must be lists.
- **One line each**: question text, option labels and design titles hold no line breaks (a break
  could forge a line in the copied answers). Option labels are unique within a question, and
  "Not sure, ticket it" is never listed: the page adds it.
- **`approval`** is the record Gate 2 reads: `{ "answer", "round", "at" }`, where `answer` is
  `"approved"` or `"approved-auto-approve"` (auto-approve), `round` the round Josh approved in, and
  `at` an ISO date (`2026-11-13` or `2026-11-13T17:40:00Z`); `round` is no later than the page's
  `round`. It is written whether he approved on the page or in chat; no field means not
  approved yet. Any other shape is refused, and so is an approval while something is still open.
  With it set, the page shows the approval in place of the choice. `offerApproval` (a boolean) only
  overrides whether the choice is offered.

- **Designs** appear only when the work changes what a user sees. A background-only change (a
  scheduled event, a data clean-up, an integration) has no `designs` key.
- More than one design: each gets a "Pick design X" radio (the recommended one preselected and
  labelled) and its own notes box, plus a "None of these" option. One design: no radio, just its
  notes box. Several designs with none recommended: nothing is preselected and the builder warns.
- Every question needs exactly one `"recommended": true` option; the page preselects and labels it,
  and adds "Not sure, ticket it" and a comment box.
- **Nothing open** (no questions, at most one design) → the page offers the approval choice:
  Approved (preselected), Approved, auto-approve, Not yet, with a comment box.
- One "Anything else" notes box and one **Copy answers** button at the end. It copies every pick,
  every comment and the notes as plain text, starting `<TICKET> Gate 1 round <n> answers`; when the
  clipboard is blocked it shows the text selected in a box for Ctrl+C.

## How a design is shown

Each design is its own `<iframe srcdoc sandbox="allow-scripts">` document: the app's theme (held once
in the page and handed to every frame by message) styles the design and nothing else, the page's
own look never reaches the design, and a design's script runs in an origin of its own, so it can't
reach or change the page around it. Inside the frame the markup sits in `div.mx-page {pageClass}` (when `pageClass` is set) on
the theme's own body, so the theme's page-level rules and fonts apply as in the app. The frame is
`width` px wide (default 1024, `"auto"` = the plate's width) and scrolls sideways inside its plate on
a phone; its height follows the content, at least `minHeight`.

Markup is authored HTML: exactly what Mendix renders for each widget (`widget-markup.md`), with
realistic data. Mark the outermost element(s) of what changes with `data-g1-changed`; the page
outlines them (a checkbox turns the outline off).

### Working clicks, without writing script

| Markup | What a click does |
|---|---|
| a tab in a `.mx-tabcontainer` | switches tab and pane, as Mendix does |
| the header of a `.mx-groupbox-collapsible` | collapses / expands it |
| `.widget-combobox-input-container` / a `.widget-combobox-item` | opens the menu / sets the value and closes it |
| `data-g1-open="#id"` | shows the element(s) the selector names |
| `data-g1-close` (inside a popup) or `data-g1-close="#id"` | hides the popup it is in, or what the selector names |
| `data-g1-toggle="#id"` | shows or hides what the selector names |
| `<div data-g1-popup id="…" hidden>` holding the window and underlay markup | a popup: placed where the Mendix client places it, the frame grows to fit; its header's `×` closes it |
| `<a href="#">` | stays on the page |

Anything else goes in `script`, the body of `function(root)` (root is the frame's content element):
filter the sample rows, change a status after a confirm. Keep it inside `root`; no network, no
storage. A script that throws shows a one-line note under its design instead of breaking the page.
