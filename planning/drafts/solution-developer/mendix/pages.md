# Screens

- **Words are kept once for each language.** Read which language each one is before changing it: the first isn't always English. *T 11.12 to 11.18*
- **Styling inside a table's columns can be lost** by any change to that page (Data grid 2). Read which there are first. If they're gone after, the person has to set them again in Studio Pro, so
  list each one. On 11.12 to 11.16, `ped_update_document` leaves them alone. *T 11.12, 11.15, 11.16*
- **Up to 11.15, `pg_patch_page` keeps only the English title.** Use `ped_update_document` on the exact text for a small change. Otherwise put the other languages back last. *T 11.12, 11.15*
- **Give every widget a clear name.** Without one, nobody can tell later whether it's gone. *J*
- **New page:** it needs roles, a title and a way in. Don't add it to the menu or change anyone's home page unless that was asked for. *J*
- **Use the app's own look:** the same frame, widgets and classes as the screen next to it. Never style one thing by hand. *J*
- **Closing a pop-up with the ×** can throw away what was typed on the screen behind it, when both show the same unsaved record. Try it. *S 11.15*
- **A screen can be reached more than one way.** Something that opens or closes a page behaves differently depending on where it started. Try each way in. *S*
- **A new field on a form isn't saved by being there.** Follow the button to where it's saved and checked. *J*
- **If a design was approved,** put the finished screen beside it, and report each difference. *J*
