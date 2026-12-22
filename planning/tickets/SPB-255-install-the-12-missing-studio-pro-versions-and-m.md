---
id: SPB-255
title: Install the 12 missing Studio Pro versions and make a test app for each
type: task
status: backlog
priority: P2
epic: SPB-253
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-255 — Install the 12 missing Studio Pro versions and make a test app for each

## Context

Nothing can be proven on a version that isn't installed. A Studio Pro can't open an app saved by a newer one, so the 11.12.6
throwaway is no use for 11.12.3 to 11.12.5: the base app has to be made in 11.12.2 and converted up.

## Acceptance criteria

- [ ] 11.12.3, .4, .5, .7, .8, .9, 11.13.0, 11.14.0, 11.16.0, 11.16.1, 11.17.1 and 11.18.0 are installed on studio-box-2, and the four versions already there still open their apps.
- [ ] A base test app saved in 11.12.2 holds what the proofs need: a module to write in, entities with access rules, a page, a layout, a queue, unit tests, a private constant, and two user roles.
- [ ] One command makes the test app for a version: copy the base, convert it with that version's `mx convert`, give it its own local bare remote with `refs/notes/mx_metadata`, its own ports and an `apps.json` entry.
- [ ] Each version opens its test app with no Java errors (CE6208, CE9803) and answers on its connection.

## Notes

- **Needs Josh:** the installers may ask for administrator approval, and the version-control sign-in box may need answering.
- `mx create-project` and `mx convert` both exist in 11.12.2 (checked 2026-12-22). Converting up is known to work for 11.12.6 to 11.17.0.
- Java 21 and 25 are both installed on studio-box-2. SPB-202 and SPB-216 were wrong Java paths in a version's own preferences, so check each new version's.
- Keep folder names short and with `-proof` or `throwaway` in them. 11.18 limits a versioned app's folder path to 177 characters.
- Installers are about 8 GB in all; delete them afterwards. Installed size wasn't measured, so check free space after the first two.
- One Studio Pro open at a time while proving, unless the proof is about two.
