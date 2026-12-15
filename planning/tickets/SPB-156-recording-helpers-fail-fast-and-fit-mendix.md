---
id: SPB-156
title: Recording helpers fail fast and fit Mendix
type: story
status: backlog
priority: P2
epic: SPB-155
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---

# SPB-156 — Recording helpers fail fast and fit Mendix

## Context

Audit of 2026-12-15: ten no-context agents, five on the skill (tutorial lens, stakeholder-demo lens, scripts, instructions, outside practice) and five that watched the 66 recordings in studio-box's Desktop\artifacts\recordings (30 Titan Time help-page tutorials, ticket proofs for TT-728/851/852/854/855 and WebCoQuote JJ4784-63). Contact sheets from that review: C:\Users\josh52\AppData\Local\Temp\claude\s\654228338010\scratchpad\recordings-review\.

The scripts audit and the help-page history found the library's helpers fragile enough that the tutorial agents stopped using them and drove `d.page` directly — which skips the look-only check on deployed targets. Specific faults: every wait uses Playwright's 30 s default, so a wrong widget name records 30 s of frozen video; `ok()` waits 30 s when no box is open and matches "Book"/"Lookup"; `settle()` passes before Mendix shows its progress bar, so captions land on the old screen; Mendix error popups go unnoticed; a killed run leaks a sign-in seat and leaves no video; a save failure hides the step that failed; `finish()` twice crashes; `click/type/filter` take `.first()` with no visibility filter; `dbl` clicks once first; multi-selects left open outside popups; `go("p/x")` without a slash builds a bad URL; sign-out failures are silent. The help-page agents also hand-wrote: type then Tab (Mendix commits on blur), exact/regex combo-box picks that close the menu, and info-popup dismissal.

## Acceptance criteria

- [ ] Helpers fail after a short default timeout (about 8 s, overridable per call and per demo) and the error names the widget
- [ ] `ok()` clicks only a visible message-box button whose text is exactly OK (or the given text) and returns at once when none is open
- [ ] `settle()` also waits until the app's server calls have finished, so the next step lands on the new screen
- [ ] A Mendix error popup or a failed server call stops the demo with `APP ERROR` and the message
- [ ] Ctrl-C / SIGTERM signs out and saves what was recorded; `run()` reports the failing step even if saving then fails; `finish()` can be called twice
- [ ] `click`, `type`, `pick`, `filter` act on the first visible match, take `{ nth }`, and `click` accepts a locator so scripts never need `d.page` to click; `type` commits with Tab; `pick` takes exact or regex text and closes the menu everywhere; `dbl` double-clicks only
- [ ] `go()` accepts a path with or without its leading slash; a failed sign-out is reported
- [ ] A fixture-page test (static HTML with Mendix class names, skipped when Playwright is absent) drives `settle`, `ok`, `pick`, `click` and `run`'s failure path

## Notes

