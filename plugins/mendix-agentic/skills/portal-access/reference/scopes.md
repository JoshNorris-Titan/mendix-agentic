# What to tick on the token

Mendix calls these scopes. Names are from Mendix's docs (read 2026-12-22); the token page may word them differently. A token's
scopes can't be changed afterwards: a missing one means a new token (`token store` replaces the old copy).

| For | Scopes |
|---|---|
| Looking (portal-access, check-logs, release-runbook, deployment-summary, cloud-dev-proof) | `mx:deployment:read` `mx:app:metadata:read` `mx:app:roles:read` `mx:modelrepository:repo:read` `mx:webhook:read` `mx:epics:read` `mx:feedback:read` `mx:audit-logging:read` `mx:datahub:services:read` |
| Company lookups (company-lookup) | `mx:datahub:services:read` `mx:app:categories:read` `mx:audit-logging:read`; `mx:app:metadata:read` for the company's ID |
| marketplace-update | `mx:marketplace-content:read` |
| Git, for the app's repository | `mx:modelrepository:repo:read` `mx:modelrepository:repo:write` |
| Deploying (cloud-deploy) | `mx:deployment:write` `mx:build:read` `mx:build:write` `mx:modelrepository:write` |
| Backups (cloud-backups) | `mx:deployment:read` `mx:deployment:write` |
| Settings, start and stop, scaling, tags, webhooks (cloud-environment) | `mx:deployment:read` `mx:deployment:write` `mx:webhook:read` `mx:webhook:write` |
| Team and project (portal-project) | `mx:app:metadata:read` `mx:app:roles:read` `mx:app:team:write` `mx:app:create` `mx:app:delete` `mx:deployment:write` |
| Feedback and the Mendix board (feedback-and-stories) | `mx:feedback:read` `mx:feedback:write` `mx:epics:read` `mx:epics:write` |

An environment also needs Josh's own rights there: API access, deploying (Transport Rights) and backups. `access` shows them.
