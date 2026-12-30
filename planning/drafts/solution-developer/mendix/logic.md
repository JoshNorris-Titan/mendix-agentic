# Logic

**Writing it**

- **An empty shell passes for a step.** Before 11.18, steps are often made without their action, conditions without their test and ends without their answer. Make the outline, read it, fill those in, read it again. *T 11.12 to 11.17*
- **Follow every line.** After adding a step, read where each line starts and ends, including the ones for *false*, *empty* and errors. *S 11.15*
- **A choice on a list of values needs a line for every value, and one for empty.** *T*

**Conditions**

- Links are written in full: `$Order/Shop.Order_Customer/…`. Divide with `div`. *Not* is `not(…)`. *T*
- In logic, a value is `Shop.Status.Open`; in a filter it's `'Open'`, the stored name in quotes. *T*
- **`=` on text cares about capitals** on most databases. "ACME" won't match "Acme". *S*
- A filter that finds nothing isn't an error. Check the stored name, the direction of the link, and whether access hides the records. *T*

**Many records**

- **Nothing that reads, saves, deletes or calls out goes inside a loop.** Collect, then do it once after. *M*
- Filter in the search itself, not afterwards. *M*
- **The exception is records already in hand, such as ticked rows.** On 11.18 a database search can't be limited to them (`[id = $List]` is an error). Filter that list itself. *S 11.18*
- Work through large numbers in batches of about 500 to 1,000, each saved by itself. Don't skip ahead by count over records the batch has just changed: it misses some. *J*
- Never load an unlimited list for a screen. *M*

**When something fails**

- **Every call to another system or to Java code needs its own error path:** write it to the log, then stop or say it failed. *J*
- **Never "continue" on an error.** It carries on as if it worked. *J*
- *Custom without rollback* isn't allowed on a step inside a loop (error CE0644). Move the step into its own microflow, or handle it another way. *S*

**When a save is refused**

- **A rule that runs before saving stops the save, but hides the reason.** When it answers *false*, the person sees "An error occurred, please contact your system administrator", even if the rule also shows
  a message on the field. Keep the rule, because it covers every way in. Then have the button they press check first and give the reason, and try it on screen. *T 11.18*

**Changing what's there**

- A changed parameter or answer breaks everything that calls it: buttons, menus, other logic, scheduled jobs, other systems. *J*
- Follow this app's names and folders, not Mendix's examples. *J*
- Past about 25 steps, split it. *M*
