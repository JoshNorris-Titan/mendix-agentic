# SPB-267 evidence: six gates, retired settings, doctor

Generated 2026-11-13T23:07:32.498Z from the worktree's plugin.

## settings file used (C:\Users\Josh\AppData\Local\Temp\spb267-E7GuQd\.claude\mendix-project.json)

```
{
  "name": "Titan Time (as before SPB-265)",
  "checkout": "main",
  "mcpPort": 7782,
  "studioProVersion": "11.12.2",
  "workflow": {
    "rules": [
      "main/CLAUDE.md",
      "ui/CLAUDE.md"
    ],
    "mirror": "ui",
    "skip": [
      "plan"
    ],
    "steps": {
      "plan": "Gate 1",
      "mirror": "Gate 2",
      "build": "Gate 3",
      "review": "Gate 4",
      "verify": "Gate 5",
      "summary": "Gate 6"
    },
    "tests": "tests"
  },
  "mirror": {
    "nightly": true,
    "stylingFastLane": true,
    "mendixInstall": "C:/Program Files/Mendix/11.12.2"
  },
  "gate1": {
    "output": "page"
  },
  "screenDemo": {
    "target": "mirror",
    "mirrorPort": 5173,
    "dev": {
      "url": "https://titantime100-development.mendixcloud.com"
    }
  }
}
```

## node lib/settings.mjs --workspace <ws> steps

```
[
  {
    "key": "understand",
    "name": "Gate 1",
    "skill": "gate-1-understand",
    "skipped": false
  },
  {
    "key": "plan",
    "name": "Gate 2",
    "skill": "gate-2-plan",
    "skipped": true
  },
  {
    "key": "build",
    "name": "Gate 3",
    "skill": "gate-3-build",
    "skipped": false
  },
  {
    "key": "review",
    "name": "Gate 4",
    "skill": "gate-4-review",
    "skipped": false
  },
  {
    "key": "prove",
    "name": "Gate 5",
    "skill": "gate-5-prove",
    "skipped": false
  },
  {
    "key": "summary",
    "name": "Gate 6",
    "skill": "gate-6-summary",
    "skipped": false
  }
]
```

## node lib/settings.mjs --workspace <ws> screenDemo

```
{
  "target": "app",
  "deployed": {
    "url": "https://titantime100-development.mendixcloud.com",
    "signInPath": "/login.html",
    "usernameField": "#usernameInput",
    "passwordField": "#passwordInput",
    "signInButton": "#loginButton",
    "passwordEnv": "MX_DEV_PASSWORD",
    "changeAccounts": []
  },
  "dir": "C:\\Users\\Josh\\Desktop\\artifacts\\recordings"
}
```

## node lib/settings.mjs --workspace <ws> studioProInstall

```
"C:/Program Files/Mendix/11.12.2"
```

## workspace doctor: doctor(ws) lines (the app-identity check is left out: no Studio Pro here)

```
== ports ==
  ok    ports mcpPort 7782, localAppUrl 8080 are unique and not reserved
== connection settings ==
  WARN  .mcp.json missing: sessions here have no Studio Pro connection
== widgets ==
  ok    widgets: the suite's default: hand-built tables (grid-tables.md); set standardMendixMode to true for Mendix's own widgets
== checkout ==
  ok    mpr: App.mpr
  ok    no agent settings inside the checkout
== settings ==
  WARN  .claude/mendix-project.json: delete "workflow.mirror": the mirror was retired (SPB-265)
  WARN  .claude/mendix-project.json: delete "workflow.steps": the six gates are numbered the same in every project; a project no longer renames them (SPB-265)
  WARN  .claude/mendix-project.json: delete "screenDemo.mirrorPort": the mirror was retired (SPB-265)
  WARN  .claude/mendix-project.json: delete "gate1.output": Gate 1 is always a local page now (SPB-265)
  WARN  .claude/mendix-project.json: delete "mirror.nightly": the mirror was retired (SPB-265)
  WARN  .claude/mendix-project.json: delete "mirror.stylingFastLane": the mirror was retired (SPB-265)
  WARN  .claude/mendix-project.json: move "mirror.mendixInstall" to "studioProInstall" (read there until then)
  WARN  .claude/mendix-project.json: change "screenDemo.target" from "mirror" to "app" (read as "app" until then): the mirror was retired (SPB-265)
  WARN  .claude/mendix-project.json: rename "screenDemo.dev" to "screenDemo.deployed" (read there until then)
```

## session start notes (sessionNotes)

```
This project leaves out the plan stop ("plan" in workflow.skip): Gate 1's approval is the go-ahead. Gate 2 still writes the plan file as the build's notes, then goes straight on to Gate 3 without stopping.

mendix-agentic settings: .claude/mendix-project.json still has settings the suite retired or renamed, which it reads past: delete "workflow.mirror": the mirror was retired (SPB-265); delete "workflow.steps": the six gates are numbered the same in every project; a project no longer renames them (SPB-265); delete "screenDemo.mirrorPort": the mirror was retired (SPB-265); delete "gate1.output": Gate 1 is always a local page now (SPB-265); delete "mirror.nightly": the mirror was retired (SPB-265); delete "mirror.stylingFastLane": the mirror was retired (SPB-265); move "mirror.mendixInstall" to "studioProInstall" (read there until then); change "screenDemo.target" from "mirror" to "app" (read as "app" until then): the mirror was retired (SPB-265); rename "screenDemo.dev" to "screenDemo.deployed" (read there until then). The workspace doctor (studio-pro-authoring/scripts/workspace-doctor.mjs) lists them too.
```

