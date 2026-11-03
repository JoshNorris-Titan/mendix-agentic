# The comparison page

Built by `scripts/build-page.mjs` from `templates/options-page.html`. Loosely based on the TT-788
page (`C:\Users\Josh\Desktop\artifacts\line-items-discoverability-options.html`): a brief, then one
plate per option with a working mockup and Good / Watch out / Size beneath it.

## What is on it, top to bottom

1. **Header**: ticket · design options · Gate 2, the question being decided, one-line lede.
2. **Brief**: "Why it needs work" and "What a good design must do" (from `page.problem` and
   `page.mustDo`; hidden when both are empty).
3. **Jump links** to each plate, and a **Stacked / Side by side** toggle. Side by side puts the
   plates in a sideways-scrolling row; below 760px it is always stacked.
4. **Plates**: "0 Today" first when the baseline came back, then A–E. Each has the title, a tag
   (rules ok / N rule notes / today), the summary, the mockup, Good / Watch out / Size, a
   "Screen-rule notes" box when the check or the lint found something, and a closed
   "How it would be built" (build notes, new theme classes, accessibility).
5. **At a glance**: one row per option with size, how many watch-outs and how many rule notes.
6. **Your pick**: a radio per option, a note box, and "Copy my pick", which copies one line Josh
   pastes back into the chat. The pick is remembered in this browser only.

## Design rules it keeps

- Josh's artifact rule: a local `.html` in the workspace's `work/design-options/`, opened with
  `Start-Process`, path given. Never published, so it has its own `<!doctype html>` (a page opened
  straight off disk otherwise renders in quirks mode).
- The page chrome follows the artifact-design contract: colour tokens on `:root` with both dark
  blocks, an explicit body background, a 16px safe-area gutter, Google Fonts only (IBM Plex Sans and
  Mono, as on the TT-788 page), no horizontal page scroll (mockups and the table scroll inside their
  own frames).
- Mockups are framed in `.app-screen` with the project's tokens scoped to that frame, so the app's
  own look never mixes with the page's and does not follow the page into dark mode.
- Each option's CSS is injected as its own style block and must be scoped to `.opt-<id>`; the
  lint flags anything that is not. A mockup script that throws shows a one-line note under its
  mockup instead of breaking the page.

## Changing the page

Edit the template, rebuild an old page from its saved `.json` to check it, and look at it once at
desktop and phone width. Keep data out of the template: everything per-run comes from the JSON.
