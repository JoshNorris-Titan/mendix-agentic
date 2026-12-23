---
id: SPB-264
title: Try every read action with a real token on Titan Time
type: spike
status: done
priority: P2
epic: SPB-263
estimate: M
assignee: josh
labels: []
depends_on: [SPB-191]
requested_by: 
---

# SPB-264 — Try every read action with a real token on Titan Time

## Context

The plan rests on Mendix's docs, which disagree in places (which scopes cover building, for one). Before building, find out what a token on Josh's account can reach on Titan Time.

## Acceptance criteria

- [x] Each read action in the plan has a recorded result on Titan Time: works, refused (with the status), or not available
- [x] Josh's permissions per environment are listed: API Access, Transport Rights, Backups Access, Manage Permissions, and whether he is the Technical Contact
- [x] The scope list Josh should tick is in `portal-access`'s `scopes.md`; what his saved token may change is known as far as real changes showed it, and the rest is found out in SPB-287
- [x] It is known whether audit logs, the Catalog and category reads work without a Mendix Admin
- [x] Nothing was changed in Mendix, and no token or secret value is in the notes

## Notes

- No new token needed: Josh said to use the general one already saved (2026-12-22). `MENDIX_PAT`, `~/.mendix/deployment-pat.txt` and `~/.mendix/marketplace-pat.txt` on studio-box-2 are the same token.
- Mendix keeps API Access off for Production by default, because it skips two-factor sign-in. On Titan Time it is already on for Josh.
- **Results, 2026-12-22, GET only, all five projects on studio-box-2** (`planning/reviews/spb-264-evidence/probe.txt`, script beside it; Brookfield and DataConnect not tried):
- Titan Time (licensed): everything answered 200: project, team, repository, environments, packages, settings, tags, logs, backups, permissions, webhooks, feedback, epics and stories. The pipeline call got past the token (404 for a made-up run); whether any pipeline exists isn't known.
- Josh on Titan Time: SCRUM Master, not the Technical Contact. API access, deploy, backups, logs and manage permissions are on for all three environments; alerts on Production only.
- Talon, Ameristar, WebCoQuote, Purchasing: all free apps, all sandboxes stopped at the time. Packages, settings, tags and logs are refused (403 SANDBOX_NOT_ALLOWED), environment permissions and pipelines aren't available. **Listing backups does work**, which the docs don't say. Epics answer on WebCoQuote and Purchasing (20 stories in the first page), 404 on Talon and Ameristar.
- Company-wide without an Admin: audit logs, Catalog, categories, roles and company projects all answered 200. Certificates refused (403, not a company admin).
- Still open: which write permissions are ticked on the token. Reading can't show it. The token page can, or the first real change in SPB-266.

**What real changes showed about the saved token (2026-12-23):** it may build and deploy (SPB-266), make and download backups, change settings, stop and start (SPB-268), and make a project with a free app (SPB-269). Not known until tried: team and rights, deleting a project, webhooks, tags, feedback and the Epics board. Nothing was found missing. The token page itself wasn't opened.
