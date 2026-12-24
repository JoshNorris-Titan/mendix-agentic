---
name: portal-project
description: Manage the Mendix project itself in the Mendix Portal with Josh's saved token - list the team with everyone's role and environment permissions, add or remove someone, change a role, change what someone may do on an environment, hand over the technical contact, make a new Mendix project (with a free app environment if wanted), or delete this one. Every change to people's access waits for a yes Josh types, and a deletion for the project's exact name. Finds the Mendix number of someone he names among the projects he is on. Use when Josh says "who is on the team", "who can deploy to Production", "add Ann to the project", "remove Bob", "make Ann a Scrum Master", "give Bob backups on Acceptance", "change the technical contact", "create a Mendix project", or "delete this project". Not for user accounts inside the app, and not for setting up a new app's workspace (mendix-starter's new-mendix-project).
---

# The project and its people

Everything goes through `portal-access`: read its *Rules for every change* first; they hold here. `<portal>` is
`node "${CLAUDE_PLUGIN_ROOT}/skills/portal-access/scripts/portal.mjs"`, run from the workspace.

Only when Josh asked for it in this session. A hands-off run or a subagent can only look. Each change is planned (`plan`), told to
Josh in his words, then run with its `run` command, on its own. `create` and `project-delete` can take many minutes: run those two **in the background** as well.

## Who is there

`<portal> people`: the team with roles, what each role may do, the technical contact, and what each person may do on every environment.
Mendix lists the team by name and number and an environment's permissions by e-mail address, and links the two nowhere: match them only when it is
obvious, and say so. Give Josh what he asked, not the whole list. An invitation nobody has accepted yet isn't in it; the Portal shows those.

## Change the team

```
<portal> plan member-add --person <number> --name "<their name>" --role "<Role>"
<portal> plan member-remove --person "<name or number>"
<portal> plan member-role --person "<name or number>" --role "<Role>"
```

- **All three wait for the yes he types** (`portal-access`, rule 4). The plan has the person, what they may do now and what they may do then. One person at a time.
- **Adding takes the person's number,** not an e-mail address: only a Mendix Admin can look a number up. Never guess one. When Josh names someone and has no number, look it up (below).
  If nobody has it, Josh invites them by e-mail in the Portal, under Access Management.
- **Someone from another company** gets an invitation by e-mail and is on the team once they accept it. Say that before he answers.
- **`THE NAMES DIFFER`** means that number is somebody else, who now has access. Tell him first thing and offer to remove them.
- **Josh himself, or the last person with full rights:** the plan says so. Repeat that sentence to him; don't let it sit in a list.
- **A project another company owns:** its roles may not be shown to Josh. Removing someone still works; adding and changing a role are then done by someone there, and the refusal says so.
- Someone who is there through a Mendix team is changed only by a Mendix Admin, in Control Center.

### Someone's number

```
<portal> read person-find --person "<their name>"
```

Only for a person Josh named in this session, never to see who there is; a hands-off run is refused it, and a subagent doesn't do it. It looks through the teams of the projects Josh is on (100 at most) and gives only
the people whose name has every word asked for: name, number, and an e-mail address if Mendix gives one. It never says which project they came from; don't go and find out.

- **One:** tell Josh the name and number and ask whether that is the person. **More than one:** show them all and let him pick, also when one looks likely. Then plan `member-add`, which waits for his typed yes as always.
- **None:** say so, pass on what it says about other ways to the number, and any line that says not everything was looked at.
- Mendix's documentation gives members no e-mail address, so looking for one normally only says that: ask for the name.

## Change what someone may do on an environment

```
<portal> plan rights --env <Environment> --person <e-mail> [--deploy yes|no] [--backups yes|no] [--alerts yes|no] [--api yes|no] [--logs yes|no] [--manage yes|no]
```

Name only what changes; the rest stays. `--manage` (who may change permissions) is the technical contact's alone. On Production `--api yes` lets that
person's token in without two-factor sign-in: say so. `OTHERS CHANGED TOO`: tell him who, and what they had.

## The technical contact

`<portal> plan technical-contact --person <e-mail>`: only its current holder or a Mendix Admin can, and not on a free app. When Josh can't, it says who can: give him that name.
When it is Josh's own to give away, only the new one can give it back.

## Make a new project

```
<portal> plan create --name "<Name>" [--description "<one line>"] [--free yes]
```

- Run it from a suite workspace, or from the new app's own empty folder (`cd "<folder>" && <portal> ...`, for `run` too); Claude Code's settings and an empty git repository may be in it. It touches no existing app. Letters, digits, spaces, `-` and `_` in the name, no quotes, brackets or commas in the description; it is seen by the whole company, so nothing about the tooling.
- It doesn't wait for a typed yes, but only make one he asked for, with the name he gave. `--free yes` only when he wants an environment.
- It is asked for once. `isn't known whether` means look in the Portal; never plan it again to be sure.
- **Only the environment is missing** (it failed, or wasn't asked for): plan the same `create` with `--free yes` from the same folder. The plan then says it asks for the environment alone; if it says anything else, stop. When Mendix keeps refusing, Josh opens the project in Studio Pro and presses Publish, which makes it.
- It starts as Mendix's blank web app on Mendix's newest version. Opening it in Studio Pro is Josh's: Open App, from Mendix's server.

## Delete this project

`<portal> plan project-delete`: the checkout's own project only, and only when he asked for exactly that. Not to tidy up, and not to get rid of an app's data (`cloud-backups`).

1. Say it plainly: the repository goes too, with every commit, and it can't be undone. An app on a licensed node can't be deleted this way.
2. Check that nothing on it is still wanted: name the people on the team, and any branch on the server that isn't in the checkout (`git branch -r`).
3. Run it once. He is shown the words: `delete <the exact name> <six characters>`. A plain yes doesn't count. Never write those words anywhere but in your message to him: a command, message or timer that holds them is refused from the moment the deletion is planned.
4. Afterwards the copy on this machine is still there. Leave it.

## When it doesn't work

`Nothing was changed`: Mendix said no; pass on who can. `wasn't seen` or `isn't known`: look with `<portal> people` before anything else, and tell him what you see. `<portal> last` shows how far it got.

## Checks

Report as **passed**, **failed** or **not run**: the team or the permissions read back as planned; the invitation went out; the new project is there, with its environment if asked for; the deleted project is gone.
