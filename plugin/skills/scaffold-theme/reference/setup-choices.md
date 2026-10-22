# Theme defaults: languages, formats, navigation profiles, brand

Read this before step 1 of the skill. Nothing here is asked: every value comes from the Theme
rows of `new-mendix-project/defaults.md`, as resolved at the top of `work/setup.md` (a kickoff
override wins). These cost far more to change once pages exist, so an override belongs in the
kickoff line. Record the values in the workspace's `docs/theme.md`, then write them as below.
Settings mechanics are in the authoring skill's `app-settings.md` and `navigation.md`.

| Setting | Default | Override words | Where it is written |
|---|---|---|---|
| Brand colour (one hex) | `#0b5cad` | `brand <hex>` | `_palette.scss` `raw-brand-600`. The template already holds the default with `raw-brand-700` (hover, darker) and `raw-brand-50` (tint); an override derives both and re-runs the contrast check. |
| Font | system font stack (no download) | `font <Google font>` | `_palette.scss` `raw-font-sans`; a web font adds a plain `@import url(…)` as the first line of the theme module's `main.scss` |
| App icon | none (no Atlas image) | `icon <path>` | an image in the theme module, set as the profile's app icon. A fresh 11.15 app points `appIcon` at `Atlas_Core.Content.Mendix`; with no icon, clear it |
| Class prefix | `app` | none | every template's `{{PREFIX}}` |
| Theme module name | `<Short>_Theme` | `theme <name>` | made by `scaffold-model-structure` |
| Dark mode | light only | `dark mode` | `docs/theme.md`; see `tokens.md` |
| Default language | English, United States (`en_US`) | `languages …` | `Settings$LanguageSettings`: `defaultLanguageCode`, first in `languages` |
| Other languages | none | `languages …` | more `Settings$Language` entries. Every caption written over the connection then needs one translation per language. |
| Date, time, date-time formats | the language's own (empty) | `languages …` | `Settings$Language`: `customDateFormat`, `customTimeFormat`, `customDateTimeFormat` (Java patterns, e.g. `dd-MM-yyyy`, `HH:mm`) |
| Number format | follows the language | none | nothing to write: Mendix formats numbers by the user's language |
| Navigation profiles | Responsive only | `navigation …` | Do not add Tablet, Phone or native profiles. Each added profile needs its own menu, home page, layouts and Atlas exclusion switches back on for its layout type. |
| Sign-in email label | "User name" (the runtime's own label, kept) | none | nothing to write; noted in `docs/theme.md`. The override is in `layouts-and-pages.md` → Sign-in |

With every default, a fresh 11.15 app already has the language settings above (`en_US`, no
custom formats): step 9 reads them back and writes nothing.

## Notes

- **User-facing text stays translatable** even with one language: captions are text objects
  with a translation per language, never text baked into an expression or a CSS `content:`.
  The `batch_translate` and `check_translation_status` handlers exist on 11.15 for later.
- **Language of the page:** `login.html` and the static error pages get `lang="<default>"` from
  the template (`en` for `en_US`). Whether the React client sets `<html lang>` from the user's
  language at runtime is unverified on 11.15; if it does not, a custom `/theme/web/index.html`
  (the runtime's template, found at `C:\Program Files\Mendix\<version>\modeler\runtemplates\deployment\react-web\index.html`)
  with the right `lang` is the fix. Claude checks it in the browser after the first app run.
- **Time zones** are the Core step's rows (`scheduledEventTimeZoneCode`,
  `defaultTimeZoneCode`), not this one.
- Writing settings and navigation over the connection is untested on 11.15 (unverified). If a
  write is refused, record the old value, park the exact App Settings or Navigation change as a
  Sitting B6 row, and go on.
