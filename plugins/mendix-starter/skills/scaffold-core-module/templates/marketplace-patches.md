# {{NAME}}: Marketplace module patches

Marketplace modules carrying a change of ours in their own code. **Updating one of these modules
from the Marketplace overwrites it and silently removes the patch**: nothing fails to compile and
no test notices. Before updating a module listed here, read its entry; re-apply the patch after.

Rules:

- Patch a Marketplace module only when there is no way around it from our own modules (a wrapper
  flow, a Java class of our own, a configuration setting). Say in the plan why not.
- Every patched line is marked with a comment `{{MARKER}}` (for example `// {{NAME}} patch:` in
  Java, `<!-- {{NAME}} patch: -->` in XML), so a search for the marker finds every one:
  `grep -rn "{{MARKER}}" javasource/ javascriptsource/ widgets/ themesource/`.
- One entry per module, written in the same change as the patch.
- Model changes inside a Marketplace module are not possible over the connection (those modules
  are read-only there); a model patch is a manual Studio Pro step and is listed here the same way.

## Entry template

### <Module name> (`<path>`)

**Patched against:** module version <x.y.z>.

**What it fixes.** The problem, in plain words, and how it showed.

**The patch:**

| File | Change |
|---|---|

**After re-applying it:** how to prove it works (a unit test, a run, a log line).
