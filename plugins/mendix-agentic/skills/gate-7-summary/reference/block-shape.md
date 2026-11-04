# The change blocks

One block per changed element. Microflows and pages are both first class, each with its own block;
pages are never a footnote.

Microflows read *"in order to"*:

```
UPDATED <Module>.ACT_<Name>:
removed ___ in order to ___
added ___ in order to ___
changed ___ to ___ in order to ___

ADDED NEW MICROFLOW <Module>.ACT_<Name>:
this does ___ in order to ___
```

Pages read *"so that"*:

```
UPDATED <Module>.<PageName>:
changed ___ so that ___
added ___ so that ___
removed ___ so that ___

NEW PAGE <Module>.<PageName>:
this does ___ by ___ so that ___
```

Anything deleted:

```
REMOVED <Module>.<Name>:
<what it did>, removed in order to / so that ___
```

Other elements (entity, enumeration, security, constant) take `UPDATED` / `ADDED` / `REMOVED` with
the kind named (`ADDED NEW ENTITY`, `UPDATED SECURITY`) and the same "in order to" wording.

## Rules

- Pick the header by kind and by whether the element is new, changed or gone.
- A blank line between every single change.
- Always the *why*, from the ticket and the surrounding logic, not only the mechanical what.
- **Ignore layout noise**: microflow positions, anchors and line routing; page widget coordinates
  and styling-only reshuffles. Report what changes behaviour or content: sort order, data sources,
  visibility, widgets added or removed, button actions, validation, parameters.
- **Most important element first.** Microflow and page blocks mix freely; order by importance, not
  by kind.
- **Flag suspicious leftovers after the blocks**, as short notes, never inside a block: unused
  variables, declarations nothing uses, an empty sort bar, logic that looks half finished.
- If an element can't be resolved to a name, say so; never guess at what it changed.
