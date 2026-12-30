# The design page

Write the designs to `page.json` in the work folder, then run:

```
node "<this skill>/scripts/build-page.mjs" "<the Mendix app's folder>" "<work folder>"
```

The app's folder is the one with its `.mpr` file; ask if you can't tell which. It's only read: the app's theme, fonts and images are
copied into the page.

The builder writes `design.html`, then opens each design in a hidden Chrome, Edge or Brave, tries its clicks, and saves a picture of each
state in `pictures/`. It prints:

- `failed`: fix it.
- `note`: check it. Pass on anything it says to tell the person.
- `picture`: open it and look. A click that does nothing is fine only when nothing in the design is meant to happen. After a choice in a
  combo box, check the rest of the design changed as it should. It doesn't type, so check a search box's `script` yourself.

If `node` isn't found, use Studio Pro's own on Windows:
`C:/Program Files/Mendix/<version>/modeler/tools/node/win-x64/node.exe`. If that isn't there either, ask them to install Node 22 or later.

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
  { "name": "Home page", "designs": [], "approved": true }
]
```

`name` is what the tab says, and `note` is an optional line above its designs. A tab they never opened is copied back as not
opened, with none of its picks.

- `today` is shown above the designs. It can't be picked, but the person can say what doesn't match their app. Give it the same
  `frame` and data as the designs, and no `data-ux-changed`.
- Mark one design recommended when a tab has several (its `summary` says why), and exactly one option in each question. The page adds "None of these"
  and "Not sure" itself.
- `frame.width` is the browser width to draw for, in pixels: about 390 for a phone. The theme's phone and tablet rules follow it, so a
  pop-up keeps the width of the screen behind it. `"auto"` fills the page.
- `pageClass` is the layout's and page's classes together: `export const classes` near the end of the build's page file. A new page takes
  them from a page on the same layout.
- `minHeight` leaves room for a pop-up.
- `<img src>` can name a picture as the build does, such as `img/MyModule$Images$Logo.png`.
- `approved` needs a single design and no open questions: move the answers to `settled`.

## Working clicks

| Markup | What a click does |
|---|---|
| a tab in a `.mx-tabcontainer` | switches tab and pane |
| the header of a `.mx-groupbox-collapsible` | collapses or expands it |
| `.widget-combobox-input-container` / a `.widget-combobox-item` | opens the menu / sets the value and closes it |
| `data-ux-open="#id"` | shows what the selector names |
| `data-ux-close` (inside a pop-up) or `data-ux-close="#id"` | hides the pop-up it is in, or what the selector names |
| `data-ux-toggle="#id"` | shows or hides what the selector names |
| `<div data-ux-popup id="…" hidden>` holding the window and underlay markup | a pop-up; its header's `×` closes it. When the pop-up is the design itself, leave out `hidden` and `pageClass` |
| `<a href="#">` | stays on the page |

Anything else goes in `script`, the body of `function(root)`. Keep it inside `root`, with no network or storage.
