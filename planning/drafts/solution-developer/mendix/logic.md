# Logic

**Writing it**

- **An empty shell passes for a step.** Before 11.18, steps are often made without their action, conditions without their test and ends without their answer. Make the outline, read it, fill those in, read it again. *T 11.12 to 11.17*
- **Follow every line.** After adding a step, read where each line starts and ends, including the ones for *false*, *empty* and errors. *S 11.15*
- **A choice on a list of values needs a line for every value, and one for empty.** *T*
- **Logic a person starts needs allowed roles.** *T*

**Conditions**

- Links are written in full: `$Order/Shop.Order_Customer/…`. Divide with `div`. *Not* is `not(…)`. *T*
- In logic, a value is `Shop.Status.Open`; in a filter it's `'Open'`, the stored name in quotes. *T*
- Check something isn't empty before looking inside it, every time it came from the data. *J*
- **`=` on text cares about capitals** on most databases. "ACME" won't match "Acme". *S*
- A filter that finds nothing isn't an error. Check the stored name, the direction of the link, and whether access hides the records. *T*

**Many records**

- **Nothing that reads, saves, deletes or calls out goes inside a loop.** Collect, then do it once after. *M*
- Filter in the search itself, not afterwards. *M*
- Work through large numbers in batches of about 500 to 1,000, each saved by itself. Don't skip ahead by count over records the batch has just changed: it misses some. *J*
- Never load an unlimited list for a screen. *M*

**When something fails**

- **Every call to another system or to Java code needs its own error path:** write it to the log, then stop or say it failed. *J*
- **Never "continue" on an error.** It carries on as if it worked. *J*
- *Custom without rollback* isn't allowed on a step inside a loop (error CE0644). Move the step into its own microflow, or handle it another way. *S*
- Decide what's already saved when it fails, and what the person sees. *J*

**Changing what's there**

- Find everything that calls it: buttons, menus, other logic, scheduled jobs, other systems. A changed parameter or answer breaks each one. *J*
- Follow this app's names and folders, not Mendix's examples. *J*
- Past about 25 steps, split it. *M*
