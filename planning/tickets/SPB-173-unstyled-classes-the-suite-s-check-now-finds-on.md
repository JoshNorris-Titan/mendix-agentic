---
id: SPB-173
title: "Unstyled classes the suite's check now finds on Titan Time, WebCoQuote and Ameristar"
type: task
status: in-progress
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

SPB-177 (2026-11-05, Josh at Gate 1): on the four real mirrors the classes are allow-listed as known, each reason "Known, not yet decided (SPB-177)... under SPB-173" — Titan Time `tt-first-task-none`, WebCoQuote's 13, Ameristar's 2 (in each mirror's `test/orphan-classes.allow.json`). Their quick checks are no longer red on them; this ticket replaces each placeholder reason with a decision (style, strip, or a real reason).
