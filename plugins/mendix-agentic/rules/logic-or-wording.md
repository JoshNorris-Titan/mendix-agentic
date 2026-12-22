# Logic, or wording and styling

One line, drawn once, for every step that treats a change to logic differently from a change to
wording or styling:

- **The Code Reviewer** (`code-reviewer`, *Judge the findings*): a fix that changes logic is re-run in the app
  before it counts as fixed.
- **QA** (`qa-tester`, step 2): a hands-off run whose change has logic parks when the unit
  tests can't run.

It is the same line as the **cosmetic** review tier (`solution-architect`, step 5; the reviewer's tier
table): a change that is only wording or styling is cosmetic; anything else has logic.

## Logic

Anything that decides what the app does, or which data a screen shows or saves:

- a microflow or nanoflow: any activity, decision, loop, parameter or return value in it;
- a Java or JavaScript action;
- a rule (a decision's rule, a validation rule);
- an expression, wherever it sits: in a flow, a page's conditional visibility or editability, a
  calculated attribute, an XPath constraint;
- a data source: a page's, a data view's, a list's or a grid's (database, XPath, microflow,
  nanoflow, association);
- what a button, event or widget calls (on click, on change, on enter);
- the domain model (entities, attributes, associations, enumerations), security, constants and
  scheduled events.

## Not logic: wording and styling

- captions, labels, help text, messages shown as fixed text, and their translations;
- widget names;
- styling: classes, design properties, the theme's files;
- layout: moving, grouping or removing widgets, or adding one that shows nothing new and calls
  nothing;
- images and icons.

## When it's unclear

- **A change with both is logic.** One expression among ten caption edits makes the whole change
  logic.
- **When in doubt, it's logic.** Say why in one line wherever the call is recorded.
