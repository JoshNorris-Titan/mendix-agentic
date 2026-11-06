# Setup defaults

Every setup step reads its rows here instead of asking Josh. The kickoff line overrides a row
in plain words (`roles Dispatcher, Driver`, `tz America/Denver`, `no remote`); anything else
stays as below and can be changed after the run. The resolved table (defaults plus overrides)
is written to the top of `work/setup.md` before step 1, and that is the run's record.

`<App>` is the app name from the kickoff; `<Short>` is its PascalCase short form with no
spaces (`Ameristar Orion X` → `OrionX`); `<short>` the same in lower case.

## Workspace and connection (step 1)

| Key | Default | Override words |
|---|---|---|
| Workspace | `C:\Users\Josh\Mendix\<App>` | `in <path>` |
| Checkout folder | `main` (Studio Pro's own default) | `checkout <name>` |
| Studio Pro | newest installed release, checked against the release notes | `studio pro <version>` |
| MCP port | first free port from 7790 | `port <n>` |
| Claude account | titan | `account <name>` |

## Model structure (step 3)

| Key | Default | Override words |
|---|---|---|
| Business roles | RoleA, RoleB (plus Administrator) | `roles A, B, …` |
| Main business objects | ObjectA, ObjectB | `objects A, B, …` |
| Theme module | `<Short>_Theme` | `theme <name>` |

Placeholder roles and objects are listed under "Rename later" in `work/setup.md`.

## Security (step 4)

| Key | Default | Override words |
|---|---|---|
| Admin login | `<short>_admin` | `admin <name>` |
| Admin password (local) | `1`. A local test value set in App Security; the 15-character policy covers real accounts only | `admin password <value>` |
| Who grants roles | Administrator grants every business role | `grants …` |
| Profile fields | FullName | `profile fields …` |
| Template `User` role | removed (Josh deletes it in Sitting A; business roles are created fresh, never renamed) | none |
| Demo users | off, and every demo-user entry removed | none |
| Atlas_Core.User | added to every business role while Atlas Core is installed | none |

## Core module (step 5)

| Key | Default | Override words |
|---|---|---|
| Business time zone | America/Chicago | `tz <zone>` |
| Change-log retention | 730 days | `retention <days>` |
| Production URL | blank | `production url <url>` |
| Seed scenarios | OneAccountPerRole | `seed …` |
| Test-account password | generated into `.claude/state/test-account-password`, pasted by Josh in Sitting B | none |

## Theme (step 6)

| Key | Default | Override words |
|---|---|---|
| Brand colour | `#0b5cad` | `brand <hex>` |
| Font | system font stack | `font <Google font>` |
| Icon | none | `icon <path>` |
| Dark mode | light only | `dark mode` |
| Languages and formats | en_US, the language's own formats | `languages …` |
| Navigation | Responsive profile only | `navigation …` |
| "User name" label on sign-in | kept (the runtime's own label), noted in `docs/theme.md` | none |

## Mirror (step 7)

| Key | Default | Override words |
|---|---|---|
| `git init` and first commit in `mirror/` | yes: starting the skill approves both | `no mirror git` (also recorded as `mirror.remote: false`) |
| Private GitHub remote | Claude creates `JoshNorris-Titan/<app-kebab>-mirror` (private) and pushes | `no remote` (recorded as `mirror.remote: false` in `.claude/mendix-project.json`) |
| Later commits in `mirror/` | ask, as the mirror's manual says | none |

## Verification (step 8)

| Key | Default | Override words |
|---|---|---|
| Unit Testing module | newest version the Platform supports, installed in `add` mode without asking; the version goes in the ledger | `unit testing <version>` |
| Remote API password | generated into `.claude/state/unittest-password`, pasted by Josh in Sitting B | none |

## Environments (step 9)

| Key | Default | Override words |
|---|---|---|
| Step 9 | skipped; listed under "Before the first deploy" in the final report (it needs a `mx:deployment:read` token and alert recipients) | `with environments` |

## The run itself

| Key | Default | Override words |
|---|---|---|
| Confirmation before starting | none: the resolved table is printed and the run starts. It asks only when a kickoff phrase could not be mapped to a row | `confirm first` |
| Who runs the app | Claude, through `mendix_app` (`allowRunApp` true) | none |
| Background helpers | theme, docs and mirror helpers (no connection) | `no helpers` |
