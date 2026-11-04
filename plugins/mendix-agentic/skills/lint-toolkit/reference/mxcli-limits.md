# What mxcli gets wrong

Read-only `mxcli` (`search`, `refs` / `callers` / `impact`, `lint`, `describe`, `diff-local`) is
fine as a lead. It reads the last saved state, and on some versions it misreads the model.

## Misreads, seen on Studio Pro 11.12.2 (mxcli v0.12.0)

- **Microflow bodies**: activities dropped, member-change values shifted. A call graph from mxcli
  is a lead; the body you reason about comes from `ped_read_document`.
- **String lengths** on attributes.
- **Layout-grid tablet and phone widths.**
- **Conditional visibility** on widgets.

For any of these, read over the connection (`ped_read_document`, `pg_read_page`) and label every
finding with the channel it came from. Not yet re-checked on a newer Studio Pro: until it is,
treat the list as standing there too.

## References

- `mxcli refs` has reported "no references found" for a document that plainly had one (snippets
  especially). Corroborate a negative by searching `mprcontents/` for the qualified name.
- `mxcli refs` exits 255 when it finds nothing: an empty result, not a failure.

## Don't refresh the catalog by reflex

Rebuild it (`refresh-catalog.md`) only when lint or `refs` / `callers` / `impact` is about to run,
for example a review of a change that removed or renamed an element, or one that walks callers.
It is slow, and a change that nothing will query doesn't need it. When it does run, check the
mode line says full mode.
