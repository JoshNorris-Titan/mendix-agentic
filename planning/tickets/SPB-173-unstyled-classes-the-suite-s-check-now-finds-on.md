---
id: SPB-173
title: "Unstyled classes the suite's check now finds on Titan Time, WebCoQuote and Ameristar"
type: task
status: backlog
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: [SPB-164]
requested_by: 
---

# SPB-173 — Unstyled classes the suite's check now finds on Titan Time, WebCoQuote and Ameristar

## Context

Found by SPB-164: the suite's orphan-classes test checks each app's own modules (the old copies only looked at Main/Core pages). On the proof copies: Titan Time tt-first-task-none (Main.ConsultantDashboard, Main.CreateTimesheet; its own old test already failed on it); WebCoQuote 13: card-active, dashboard-container, dashboard-wrapper, homepage-icon-container (Homepage), card-content, logo-container (Login), inner-card (Administration_Home), mx-filemanager (Attachment_View), pageheader, pageheader-fullwidth, pageheader-subtitle, pageheader-title, tabsfullwidth (Account_Overview); Ameristar mx-datepicker (5 detail pages), typ-doc-list (Order_Typing_Details). Each is defined in the theme, stripped from the page, or allow-listed with a reason in the project's test/orphan-classes.allow.json. Until then each project's quick check is red on it. The proof copies allow-list them pointing here.

## Acceptance criteria

- [ ] 

## Notes
