# Who can see and do what

Get this right the first time, and read every rule back.

- **A new rule gives read *and write* to every field unless you say otherwise.** Always send the default as none (`defaultMemberAccessRights: "None"`), then give each field what it needs. Read it back. *T 11.15*
- **A rule sent along with a new entity is dropped without a word.** Add the entity, then the rule. *T 11.15*
- **A rule can't name a field made in the same step** on 11.17 and later. If a rule's default would open the new field, set that default to none first, then add the field, give it its access in each
  rule, and put the default back. *S 11.18*
- **Rules add up.** Someone gets everything any of their rules allows, so a stricter rule beside a loose one changes nothing. Tighten the loose one, or replace it where the version can't change it. *T*
- **A rule without a condition shows every record** to that role. Fine for a list of countries, rarely for anything else. *J*
- **List every field in the rule, even those with no access.** Otherwise Studio Pro may report that access is out of date, and a person has to click **Update security**. *S 11.15*
- **Records that are never saved can't have "none" or a condition.** Give read or write, or no rule at all. *S 11.15*
- **Hiding a button isn't access.** The page and the logic behind it each need their own allowed roles. With none, nobody can use them. *T*
- **Logic can ignore access rules.** Check whether it applies them before relying on them: if it doesn't, it must check who's asking. *J*
- **People who aren't signed in** get nothing that's stored, unless the request says so. After any access change, check that what they could reach before still works. *S*
- **Which rule?** Find it by its roles and condition, never by its place in the list. If two match, stop and work out which. *T*
- **11.17 and later can't take a role off a rule this way.** Give the person the steps. *T 11.17, 11.18*
- **Errors about access only show once the app's security is fully on.** With it off, a clean check proves nothing. *T 11.12.6*

**Prove it** by signing in as someone who should see it and someone who shouldn't. A wrong condition is often valid, and just shows the wrong records.
