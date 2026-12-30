# The Mendix library

Things that go wrong in Mendix even when you know Mendix. Read only the page for what you're about to change; the plan names it.

| Changing | Page |
|---|---|
| Information the app stores: entities, fields, links between them, lists of values | `data.md` |
| Who can see or do what | `access.md` |
| Logic: microflows, conditions, imports, calls to other systems, bulk work | `logic.md` |
| Screens and tables | `pages.md` |

**A project's own rules win over these pages.**

## What belongs here

Only what an agent gets wrong without it. Not what Mendix's own guides already say, and not general advice. Each entry says what goes wrong and what to do instead, and where it came from:

- **T** tested in Studio Pro, with the versions
- **S** seen go wrong in a real build
- **M** Mendix's own advice
- **J** our judgement, not tested

An entry gets in when the same thing has gone wrong twice, or once if it was serious, and a person has agreed. If Studio Pro or a script can check it, make it a check instead. Keep a page under about
1,000 words: take one out before adding one that matters less. Never name a client, a person or a project.

Last looked over: 2026-12-30, against Studio Pro 11.12.2 to 11.18.0. Look again when a new version comes out.
