# SPB-253 prep: what the installed versions and the suite say, 2026-12-22

Read-only. No Studio Pro was opened and nothing here is proof that a route works. "In the files" means read from
`<version>\modeler\ide-client\maia-agent\*.js` or from `mx --help`. The suite was read at commit `822a9373` (2.44.0).

## 1. The 16 versions fall into two kinds of connection, not three

| Versions | Tools the connection registers | Error-check form | Read to a depth | How sure |
|---|---|---|---|---|
| 11.12.2 to 11.12.9 | document tools (`ped_*`) | `documents` list | no | .2 and .6 proven live; the rest have the same tool names and document types in the files |
| 11.13.0, 11.14.0 | document tools | `documents` list | no | files only |
| 11.15.0 | document tools, plus handlers | `filters` | yes | proven live |
| 11.16.0, 11.16.1 | **document tools**, plus handlers | `filters` is in the files | not checked | files only |
| 11.17.0, 11.17.1 | script tool (`lisp_run_script`) | `check-errors` | yes | .0 proven live; .1 has the same script guide, byte for byte |
| 11.18.0 | script tool, most likely | `check-errors` | yes | files only: the tool set is handed in from outside, and what hands it in was not traced |

**11.16 was the open question.** Its files hold the script tool too, but its connection is registered with
`{client:"mcp", strategyId:Ma}`, and `Ma` resolves to `"progressive-element-discovery"`, the same value as 11.15's. Every
script tool is allowed only for `"lisp-model"`. So 11.16 should answer like 11.15. SPB-259 stays M.

A tool being in the files doesn't mean it is offered: 11.17's files still hold every `ped_*` tool, and live it offers none.

## 2. Document types, by version (in the files)

11.12.2 to 11.12.9 are identical (17 types). Then each version adds:

| Version | Added |
|---|---|
| 11.13.0 | change data capture, Excel importer template, XML schema |
| 11.14.0 | import mapping, module security, project security, project settings; layout (read only) |
| 11.15.0 | queue, module settings; regular expression becomes writable; document template (read only) |
| 11.16.0 | data set, export mapping, consumed OData; **Java action and layout become writable** |
| 11.17.0 | building block, page template, snippet |
| 11.18.0 | **nanoflow, rule**, authentication |

The list holds only the types written in one pattern in the code, so a type missing here may still be reachable. Use the
differences, not the totals.

## 3. The script language, 11.17 to 11.18

11.18's guide differs from 11.17's. The one command name it no longer mentions is `rename`. A read's shapes come back as
`stored-element-shapes`, where 11.17 says `element-shapes`: **`lib/lisp.mjs` and `lib/mcp.mjs` must be checked against that first.**

## 4. The `mx` commands

The list of commands is the same on all 16. What differs:

| Command | Difference |
|---|---|
| `module-import` | Add only to 11.13.0. Add, replace, update on 11.14.0 and 11.15.0. A true merge (`--original-mpk`) from 11.16.0. 11.18.0 drops `replace` and `--metadata`, and **exit codes 10 to 16 become 10 to 15 with new meanings**. |
| `check` | 11.18.0 adds `--best-practice-codes` and no longer lists `-p`. |
| `convert` | Same on all, apart from the version named in the text. |

The suite's module update goes through Studio Pro's own menu, not `module-import`, so the exit codes don't affect it today.

## 5. What the suite answers today

Printed by `answers.mjs` from the suite's own functions (hands-off from its list; the last column read from `mf-build.mjs`).
Blank means "unknown".

| Version | connectionKind | errorCheckShape | writesSaveThemselves | unsavedEditsNote | sideBySide | access rules | direct commit/push | hands-off | module update | mf-build form |
|---|---|---|---|---|---|---|---|---|---|---|
| 11.12.2 | documents | documents | false | warns | false | 11.12.2 | false | true | false | relativeMiddlePoint |
| 11.12.3 | documents | documents | false | warns | false | untested | false | false | false | x, y (.2 and .6 ignore it) |
| 11.12.4 | documents | documents | false | warns | false | untested | false | false | false | x, y (.2 and .6 ignore it) |
| 11.12.5 | documents | documents | false | warns | false | untested | false | false | false | x, y (.2 and .6 ignore it) |
| 11.12.6 | documents | documents | true | none | true | full | false | true | false | relativeMiddlePoint |
| 11.12.7 | documents | documents |  | none | false | untested | false | false | false | x, y (.2 and .6 ignore it) |
| 11.12.8 | documents | documents |  | none | false | untested | false | false | false | x, y (.2 and .6 ignore it) |
| 11.12.9 | documents | documents |  | none | false | untested | false | false | false | x, y (.2 and .6 ignore it) |
| 11.13.0 |  |  |  | none | false | untested | false | false | false | x, y |
| 11.14.0 |  |  |  | none | false | untested | false | false | false | x, y |
| 11.15.0 | documents | filters | true | none | true | full | false | false | false | x, y |
| 11.16.0 |  |  |  | none | false | untested | false | false | false | x, y |
| 11.16.1 |  |  |  | none | false | untested | false | false | false | x, y |
| 11.17.0 | script | script | true | none | true | 11.17 | true | true | true | script |
| 11.17.1 | script | script | true | none | false | untested | true | false | true | script |
| 11.18.0 |  |  |  | none | false | untested | true | false | true | script |

What stands out:

- **On without proof:** direct commit and push, module update and the script form of `mf-build` are open to "11.17 and
  later", so 11.17.1 and 11.18.0 get them.
- **Disagreement:** on 11.12.7, .8, .9, 11.13.0, 11.14.0 and 11.16.x one function says it's unknown whether edits save themselves,
  while another gives no warning, as if they do. That is the unsafe direction.
- **Off without reason:** on 11.17.1 access rules and side by side are refused.
- **Unknown, though the files answer it:** the kind of connection on 11.13.0, 11.14.0, 11.16.0, 11.16.1 and 11.18.0.

## 6. Where the suite decides by version

| Decision | Where | Rule today |
|---|---|---|
| Kind of connection | `hooks/lib.mjs` `connectionKind` | 11.17 script; 11.12, 11.15 documents |
| Error-check form | `hooks/lib.mjs` `errorCheckShape`; its message text in `hooks/error-gate.mjs` | by minor version |
| Writes save themselves | `hooks/lib.mjs` `writesSaveThemselves` | 11.15, 11.17, 11.12.6 yes; before 11.12.6 no |
| Unsaved-edits warning | `studio-pro-authoring/scripts/lib/checkout.mjs` `SAVES_ON_EDIT` | 11.12.6 and later: none |
| The same, for styles | `gate-5-prove/scripts/style-reach.mjs` | 11.15 and later: none. Wrong for 11.12.6, which saves itself |
| Side by side | `open-studio-pro/scripts/launch.mjs` `SIDE_BY_SIDE_VERSIONS` | exact list |
| Access rules | `studio-pro-authoring/scripts/lib/access-rules-core.mjs` `versionCaps` | exact versions |
| Microflow forms | `studio-pro-authoring/scripts/mf-build.mjs`, four rules | mixed: exact, by minor, 11.17 and later |
| Commit and push route | `lib/vc-connection.mjs` `MIN_VERSION`, used by `lib/direct-vc.mjs`, `commit.mjs` | 11.17 and later |
| Hands-off runs | `autonomous/scripts/config.mjs` `PROVEN_VERSIONS`, used by `run.mjs`, `kickoff.ps1` | exact list |
| Module update | `marketplace-update/scripts/core.mjs` `UPDATE_FROM` (new in 2.43.0) | 11.17.0 and later |

Eleven decisions in ten files. The PowerShell scripts take their answers from the Node ones (`$p.sideBySide`), so they need no table of their own.
Messages that name a version in their text (`app-run.mjs`, `json.mjs`, `ds-smoke.mjs`, `change-set.mjs`, `lisp.mjs`, `settings.mjs`)
decide nothing, but should be reworded where they'd be wrong on a new version.
