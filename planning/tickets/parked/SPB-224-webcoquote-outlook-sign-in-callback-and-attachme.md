---
id: SPB-224
title: "WebCoQuote: Outlook sign-in callback and attachment download clean-up"
type: task
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-224 — WebCoQuote: Outlook sign-in callback and attachment download clean-up

## Context

From SPB-181 (2026-11-05): the sign-in callback should show its own message for app-side failures; SUB_Graph_DownloadAttachment leaves its temporary file on error paths. Also delete the unused entities OutlookIntegration.DownloadedFile and SalesQuotation.Attachment_2. Model changes on a local ticket branch only.

## Acceptance criteria

- [ ] 

## Notes

SPB-181 review (2026-11-05): on GetAccessToken's refresh path only a decrypt failure counts as app-side; a timeout/no response or an invalid_client after a wrong admin-saved secret still deletes the user's stored connection (a short outage forces a fresh Outlook sign-in). The callback's app-side message could also say to close the tab and try again.
