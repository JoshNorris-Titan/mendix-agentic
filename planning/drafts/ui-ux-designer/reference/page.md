# The design page

Write the designs to `page.json` in the work folder, then build the page beside it. Needs Node.

```
node "<this skill>/scripts/build-page.mjs" <work folder>/page.json <work folder>/design.html
     --theme <work folder>/theme.css --web "<app folder>/deployment/web" [--css <a widget's .css>]...
```

- `--web`: where the theme's fonts and images are found, so the page looks right on its own.
- `--css`: the stylesheet of any pluggable widget that keeps its own, such as
  `<app folder>/deployment/web/widgets/com/mendix/widget/web/combobox/Combobox.css`. Data grid 2 is already in the theme.
- It prints `passed`, `failed` and `note` lines. Fix every `failed`. A note about classes the theme doesn't style is expected
  for some of Mendix's own; a class you made up needs the design's `css`.

## The JSON

```json
{
  "title": "Filter orders by status",
  "summary": ["What will be different, in plain words."],
  "settled": [{ "topic": "Opens on", "answer": "Open orders" }],
  "designNote": "…",                       // optional line above the designs
  "today": { "markup": "…", "frame": {}, "script": "", "css": "" },   // the screen as it is now; leave out for a new one
  "designs": [{
    "id": "A", "title": "A status filter on the list", "summary": "…", "recommended": true,
    "good": ["…"], "watchOut": ["…"],      // plain words; optional
    "frame": { "width": 1024, "pageClass": "layout-atlas layout-atlas-responsive-default", "minHeight": 420 },
    "markup": "<div class='mx-name-…'>…</div>",
    "script": "…body of function(root)…",
    "css": ""                              // only classes the build would add to the theme module
  }],
  "questions": [{
    "text": "…?", "why": "…",              // "why" is optional
    "options": [{ "label": "…", "detail": "…", "recommended": true }, { "label": "…" }]
  }],
  "approved": true                         // only once they've said yes
}
```

**Several components:** put `today`, `designs`, `questions` and `approved` inside each one instead of on the page. Each gets its own tab.

```json
"components": [
  { "name": "Orders page", "note": "…", "designs": [], "questions": [] },
  { "name": "Cancel pop-up", "designs": [], "approved": true }
]
```

`name` is what the tab says, and `note` is an optional line above its designs. A tab they never opened is copied back as not
approved.

- `today` is shown above the designs. It can't be picked, but the person can say what doesn't match their app. Give it the same
  `frame` and data as the designs, and no `data-ux-changed`.
- Mark one design recommended when a tab has several, and exactly one option in each question. The page adds "None of these"
  and "Not sure" itself.
- `frame.width` is in pixels, or `"auto"`. `pageClass` is the layout's and page's classes. `minHeight` leaves room for a pop-up.
- `approved` needs a single design and no open questions: move the answers to `settled`.

## Look at the designs

```
node "<this skill>/scripts/look.mjs" <work folder>/design.html <work folder>/pictures
```

It opens the built page's designs in a hidden Chrome, Edge or Brave, tries their clicks, and saves a picture of each state: as it opens,
and after each click. Then it lists the pictures, any click that did nothing, and anything too wide for its frame. Open every
picture and look. A click that does nothing is fine only when nothing in the design is meant to happen. If there's no such browser, it says so.

## Working clicks

| Markup | What a click does |
|---|---|
| a tab in a `.mx-tabcontainer` | switches tab and pane |
| the header of a `.mx-groupbox-collapsible` | collapses or expands it |
| `.widget-combobox-input-container` / a `.widget-combobox-item` | opens the menu / sets the value and closes it |
| `data-ux-open="#id"` | shows what the selector names |
| `data-ux-close` (inside a pop-up) or `data-ux-close="#id"` | hides the pop-up it is in, or what the selector names |
| `data-ux-toggle="#id"` | shows or hides what the selector names |
| `<div data-ux-popup id="…" hidden>` holding the window and underlay markup | a pop-up; its header's `×` closes it |
| `<a href="#">` | stays on the page |

Anything else goes in `script`, the body of `function(root)`. Keep it inside `root`, with no network or storage.
