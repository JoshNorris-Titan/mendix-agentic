# Data

- **A new field needs its access set in every rule that's already on that entity.** Each rule has its own default for new fields, which can open it to people who shouldn't see it. Set it in each, then read them back. See `access.md`. *T*
- **A new field is empty on every record that already exists.** Decide what that means on each screen, filter and calculation, or fill them in as part of the change. *J*
- **Text fields are 200 characters unless you say otherwise.** Set the length on purpose, then read it back. *T 11.15* On 11.17 and later, a length sent
  while making the field can be accepted and still stay at 200: set it again in a second step. *S 11.18*
- **Decide what happens on delete, for every new link.** The default keeps the other side, which can leave records belonging to nothing. Choose: delete them too, refuse while they exist, or
  keep them on purpose. *T 11.15*
- **Read a new link back.** Which side is "one" and which is "many" is easy to get the wrong way round, and nothing complains. *S 11.15*
- **Add linked things in separate steps.** Add one entity, read again, add the next, then the link. Together they can be wired to the wrong entities. *S 11.15*
- **Never remove and re-add to rename.** The app sees a new thing, and what was stored in the old one is lost. *J*
- **Removing an entity removes its links too.** *T*
- **Index what a large table is filtered or sorted by.** Worth it from about 10,000 records. Links are indexed already. *J*
- **Rules written on the entity only cover some of what you'd want checked.** Look at how this app checks input today, and do it the same way everywhere data comes in: screens, imports and other systems. *J*
- **A list of values has two names for each value:** the one stored and the one shown. Filters and logic use the stored one. *T*
