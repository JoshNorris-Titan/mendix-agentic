# {{NAME}}: log nodes

The fixed list of log nodes. Every Log Message action uses one of these, quoted, and every node
starts with its module name. Add a node here in the same change that first uses it. Levels and
the error-handling rule: `mendix-starter:scaffold-core-module` →
`reference/error-handling-and-logging.md`.

| Node | Used for |
|---|---|
| `Core.Startup` | Start-up flows: one Info line per start, Critical when a step fails |
| `Core.Migration` | Core migrations |
| `Core.Scheduled` | Core scheduled jobs and their guarded wrappers |
| `Core.ChangeLog` | Change-log prune |
| `Core.TestData` | Seed and reset flows, guard refusals |
| `Main.Migration` | Main migrations |
| `Main.Scheduled` | Main scheduled jobs and their guarded wrappers |
