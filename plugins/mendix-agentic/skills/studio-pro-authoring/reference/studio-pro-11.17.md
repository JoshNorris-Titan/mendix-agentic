# Studio Pro 11.17: one script tool instead of the document tools

On **11.17.x** the connection has no `ped_*` tools. Every model read and write is a Lisp script sent to
`lisp_run_script`; pages keep `pg_read_page` / `pg_patch_page` as on 11.15. Everything else in this skill
(read before you update, check after the last write, a timeout is not a failure, the access-rule
procedure, house style) still holds; only the tool and the shapes change. Tested on the throwaway's
11.17 copy: `tested-limits.md`, *Studio Pro 11.17.0*.

Studio Pro's own reference is the resource `mendix://studio-pro/system-prompt` (read it first, as on
every version) and its skills, read with `read_file /skills/<name>/SKILL.md` (the list is in the
resource). Mendix's skills on 11.17 may still show JSON shapes; build the Lisp form from `describe`.

## The jobs, side by side

| Job | 11.15 | 11.17 |
| --- | --- | --- |
| Find a document | `ped_find_document` | `(find-document Microflows$Microflow MyModule)`; a folder: `(list-folder MyModule "Folder/Sub")` |
| Read | `ped_read_document` | `(read (Microflows$Microflow MyModule.ACT_X :depth 4))`; several in one call; a module singleton is `(DomainModels$DomainModel MyModule)`, a project one `(Settings$ProjectSettings nil)` |
| Shape of a type | `ped_get_schema` | `(describe Microflows$Microflow Microflows$ActionActivity …)`: constructors, every time, before building |
| Create | `ped_create_document` | `(create Constants$Constant MyModule "Folder" (Constant 'Name' 'String' 'value'))` |
| Change | `ped_update_document` (JSON-pointer ops) | `(update Type Module.Name (set (id "a1b2") :prop value) (insert (into owner prop) value) (remove (id "c3d4")))`; ids come from the latest read |
| Delete | (none; Josh in Studio Pro) | `(delete-document Type Module.Name)`: only when Josh asked for that document to go; the restore point is the whole app |
| Error check | `ped_check_errors` with `filters.documentNamePrefix` | `(check-errors :type Microflows$Microflow :document MyModule.ACT_X)`; neither filter = whole app |
| Save | `save-app.ps1` / Studio Pro's save | not needed: every create, update and delete saves itself |
| Commit, push | Studio Pro's Commit window (`vc.mjs`) | `vc.mjs` still; it uses Studio Pro's own commit and push with no window (`vc_commit` / `vc_push`, which Claude never calls itself) |
| Run the app | `app-run.mjs` | `app-run.mjs` (the `mendix_app` handler; refuses while the model has errors) |

## Traps found on 11.17.0

- **`check-errors :document` is a prefix, and case-sensitive.** A name that doesn't exist, or the wrong
  case, answers `No problems found`. The suite's `check-all.mjs` confirms a clean answer with a read;
  do the same by hand: check the exact name you just wrote, and read it if in doubt.
- **A failed script leaves its earlier writes.** Later forms answer `(skipped)`; nothing rolls back.
  Read what is there before one corrective script. Never resend the whole script.
- **Reads and writes in one script:** writes first, then reads and the check. The suite treats a
  script with any write command as a write (restore point, approval, error check before the turn ends);
  `find-document`, `list-folder`, `read`, `describe` and `check-errors` alone are reads.
- **`:check N` stays the same while the model is unchanged.** It isn't a new check id per call.
- **Not reached by the script tool:** nanoflows and scheduled events (use the `mendix-nanoflows` skill,
  and Studio Pro for scheduled events, as on 11.15).

## Microflows

The builder `scripts/mf-build.mjs --version 11.17.0` writes the whole flow as one `create` script
(`flow.lisp`); send it with `lisp_run_script`, then `check-errors` on the flow. See *Microflows on 11.17*
below for the shapes it uses.
