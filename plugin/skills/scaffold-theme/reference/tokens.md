# Tokens, utilities and the dark-mode decision

Read this when choosing colours at setup, adding or changing a token, adding a utility class, or
revisiting dark mode. `app-` below stands for the prefix chosen at setup.

## Two tiers

| Tier | Where | Names | Who reads it |
|---|---|---|---|
| Raw values | `_palette.scss` (Sass) → `_tokens.scss` (`--app-raw-*`) | colour ramps (`gray-700`, `brand-600`, `red-700`), font stacks, breakpoints | tier 2 only, and `custom-variables.scss` |
| Purpose | `_tokens.scss` | what the value is for | every rule |

`_palette.scss` is the only file with literal colours (plus the two effect tokens in
`_tokens.scss`: popup shadow and modal scrim). `check-theme.mjs` fails on a literal colour
anywhere else in the theme module.

**Purpose tokens** (all `--app-…`): `surface`, `surface-muted`, `surface-brand`, `text`,
`text-muted`, `text-on-brand`, `link`, `border` (decorative), `border-control` (3:1),
`brand`, `brand-hover`, `focus`, `focus-width`, `focus-offset`, `error`, `error-surface`,
`success`, `success-surface`, `warning`, `warning-surface`, `disabled-text`,
`disabled-surface`; spacing `space-1/2/3/4/6/8` (4 px steps); type `font`, `font-mono`,
`text-sm/md/lg/xl`, `line`, `weight-normal/strong`; shape `radius`, `target` (24 px),
`control-height`, `header-height`, `content-max`, `shadow`, `scrim`; motion `motion-fast/base/slow`,
`ease-out`, `ease-in`.

## Contrast

Each text/surface and control/surface pair is listed at the bottom of `_tokens.scss` as
`// @contrast <fg> <bg> <minimum> <measured>`. Minimums: 4.5 for text, 3.0 for control
boundaries and the focus ring, 0 for disabled (WCAG exempts inactive controls; the pair is
listed so a change is visible). The starter's defaults:

| Pair | Ratio | Pair | Ratio |
|---|---|---|---|
| text / surface | 15.80 | error / surface | 6.57 |
| text / surface-muted | 14.84 | error / error-surface | 6.05 |
| text-muted / surface | 6.11 | success / surface | 5.08 |
| text-muted / surface-muted | 5.74 | success / success-surface | 4.77 |
| link / surface | 6.67 | warning / surface | 5.93 |
| text-on-brand / brand | 6.67 | warning / warning-surface | 5.59 |
| text-on-brand / brand-hover | 8.86 | border-control / surface | 3.45 |
| brand / surface-brand | 6.07 | border-control / surface-muted | 3.24 |
| focus / surface | 6.67 | focus / surface-muted | 6.27 |
| disabled-text / disabled-surface | 3.90 (exempt) | | |

When the brand colour changes, run `check-theme.mjs`: it recomputes every pair, fails any below
its minimum, and prints the lines to paste where a recorded number is stale. A brand colour
that fails 4.5:1 with white text gets a darker `brand-600` rather than dark text on a light
button. Add a pair for every new text/surface combination a page uses.

## Dark mode: the decision

Recorded in the workspace's `docs/theme.md` at setup. Two options:

- **Light only (default).** No dark tokens, and Atlas's `_theme-dark`/`_theme-neutral` are not
  imported. Every colour still goes through a purpose token, so a dark set later is one
  `:root[data-theme="dark"]` block (or a `prefers-color-scheme` block) re-pointing tier 2, plus
  its own `@contrast` lines. No rule changes.
- **Dark from day one.** Only if the client asks. Add the dark block now, list every pair for
  both sets, and decide how the user switches (OS setting or a stored preference). Marketplace
  widgets follow through the bridge, but check each one: Atlas's own dark partial is not used.

## Utilities

Fixed set in `_layout.scss`: `app-row`, `app-stack`, `app-wrap`, `app-grow`, `app-end`,
`app-between`, `app-top`, `app-gap-1/2/3/4/6/8`, `app-grid` (auto-fill cards), `app-row-md`
(stack on phones, row from 768 px), `app-page` (content column), `app-card`. Layout regions:
`app-shell`, `app-header`, `app-app-title`, `app-nav`, `app-main`, `app-skip-link`, `app-plain`,
`app-popup`, `app-popup-footer`. States in `_states.scss`; table rules in `_tables.scss`.

Rules: flex or grid only; a container gets utilities plus at most one component class; a new
utility only when a page needs it and nothing here does the job; a utility nothing uses is
deleted. Never a layout grid, group box, table widget or scroll container to arrange things.

## Changing a token

1. Change the raw value in `_palette.scss`, or re-point the purpose token in `_tokens.scss`.
   Never add a literal anywhere else.
2. `check-theme.mjs` (contrast, raw colours), then `compile-theme.mjs`.
3. A token change reaches every screen that uses it: say so in the plan, and look at the main
   screens after the next app run (`app-run.mjs`).
