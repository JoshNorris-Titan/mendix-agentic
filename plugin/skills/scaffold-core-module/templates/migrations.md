# {{NAME}}: data migrations

Every migration that runs itself at start-up, newest last. How they work:
`mendix-starter:scaffold-core-module` → `reference/migrations.md`. Whether one has run in an
environment is answered by that database's `Core.AppliedMigration` rows, not by this file.

**Destructive = yes** means it deletes rows or overwrites values that cannot be recomputed. The
release that first carries it takes an on-demand production backup before deploying.

| Migration name | Module | What it does | Destructive | Size / batched | Added in |
|---|---|---|---|---|---|
