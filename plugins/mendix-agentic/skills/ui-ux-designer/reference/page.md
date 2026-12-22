# The UI/UX Designer's page

Built by `scripts/build-page.mjs` from `work/ui-ux-designer/<TICKET>.json`. The same JSON and the same
`.html` are rewritten until Josh approves; the JSON is the record the plan, the build and QA read.

```
node "<suite>/skills/ui-ux-designer/scripts/build-page.mjs" work/ui-ux-designer/<TICKET>.json work/ui-ux-designer/<TICKET>.html \
     --theme work/ui-ux-designer/theme.css [--css <a pluggable widget's .css>]... --web "<checkout>/deployment/web"
```

It reads `work/project-manager/<TICKET>.json` too, and refuses unless that is approved in its latest round and
doesn't say `screenChanges: false`. Title, kind and the approved summary come from it.

- `--theme`: the CSS `compile-theme.mjs` wrote (required).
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
  "round": 1,                              // this page's own rounds
  "projectManagerRound": 1,                // the approved round of the Project Manager's page these designs are for
  "settled": [{ "topic": "Opens on", "answer": "Active customers" }],
  "designNote": "…",                       // optional line above the designs
  "designs": [{
    "id": "A", "title": "A status filter on the list", "summary": "…", "recommended": true,
    "good": ["…"], "watchOut": ["…"],      // plain words; optional
    "frame": { "width": 1024, "pageClass": "layout-atlas layout-atlas-responsive-default", "minHeight": 420 },
    "markup": "<div class='mx-name-…'>…</div>",
    "script": "…body of function(root)…",
    "css": ""                              // only classes the build would add to the theme module
  }],
  "questions": [],                         // about how it looks or behaves; same shape as the Project Manager's
  "offerApproval": false,                  // optional: hides the approval choice, which otherwise always shows
  "approval": { "answer": "approved", "round": 1, "projectManagerRound": 1, "at": "2026-11-13T17:40:00Z" }   // Josh's recorded answer, set once he approves
}
```

- At least one design. **Ids** (designs and questions) hold only letters, digits, `_` and `-`, and must be
  unique. An unnamed design is A, B, C… by position. A clash is refused, not renamed. Titles are one line.
- More than one design: each gets a "Pick design X" radio (the recommended one preselected and
  labelled) and its own notes box, plus a "None of these" option. One design: no radio, just its
  notes box. Several designs with none recommended: nothing is preselected and the builder warns.
- **The approval choice** is always there: "Approved, build the design I picked" (preselected) or "Not yet,
  redraw it from my notes first". With several designs and none picked, or "None of these", the copied text
  says `Approval: Not yet (no design picked)` whatever is ticked.
- **`approval`** has the Project Manager's shape plus `projectManagerRound`, the summary's round he approved it for. It is refused while more than one design or any question is
  left, and it counts only for this page's latest `round` (take it out when you raise `round`; an earlier round's is ignored and the page asks again) and only while `projectManagerRound` is still that
  page's round.
- **Copy answers** copies every pick, comment and note as plain text, starting
  `<TICKET> UI/UX Designer round <n> answers`; when the clipboard is blocked it shows the text selected in a
  box for Ctrl+C.
- A design drawn before suite 3.0.0 used `data-g1-*` marks; the builder reads them as `data-ux-*`.

## How a design is shown

Each design is its own `<iframe srcdoc sandbox="allow-scripts">` document: the app's theme (held once
in the page and handed to every frame by message) styles the design and nothing else, the page's
own look never reaches the design, and a design's script runs in an origin of its own, so it can't
reach or change the page around it. Inside the frame the markup sits in `div.mx-page {pageClass}` (when `pageClass` is set) on
the theme's own body, so the theme's page-level rules and fonts apply as in the app. The frame is
`width` px wide (default 1024, `"auto"` = the plate's width) and scrolls sideways inside its plate on
a phone; its height follows the content, at least `minHeight`.

Markup is authored HTML: exactly what Mendix renders for each widget (`widget-markup.md`), with
realistic data. Mark the outermost element(s) of what changes with `data-ux-changed`; the page
outlines them (a checkbox turns the outline off).

### Working clicks, without writing script

| Markup | What a click does |
|---|---|
| a tab in a `.mx-tabcontainer` | switches tab and pane, as Mendix does |
| the header of a `.mx-groupbox-collapsible` | collapses / expands it |
| `.widget-combobox-input-container` / a `.widget-combobox-item` | opens the menu / sets the value and closes it |
| `data-ux-open="#id"` | shows the element(s) the selector names |
| `data-ux-close` (inside a popup) or `data-ux-close="#id"` | hides the popup it is in, or what the selector names |
| `data-ux-toggle="#id"` | shows or hides what the selector names |
| `<div data-ux-popup id="…" hidden>` holding the window and underlay markup | a popup: placed where the Mendix client places it, the frame grows to fit; its header's `×` closes it |
| `<a href="#">` | stays on the page |

Anything else goes in `script`, the body of `function(root)` (root is the frame's content element):
filter the sample rows, change a status after a confirm. Keep it inside `root`; no network, no
storage. A script that throws shows a one-line note under its design instead of breaking the page.
