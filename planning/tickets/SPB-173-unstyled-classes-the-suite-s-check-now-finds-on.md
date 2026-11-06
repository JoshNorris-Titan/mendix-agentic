---
id: SPB-173
title: "Unstyled classes the suite's check now finds on Titan Time, WebCoQuote and Ameristar"
type: task
status: done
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

- [x] Every placeholder reason in Titan Time's, WebCoQuote's and Ameristar's orphan-classes allow-list is replaced by a decision (style, strip, or keep with a checked reason)
- [x] Each mirror's orphan-classes test passes
- [x] Model strips needed are filed

## Notes

SPB-177 (2026-11-05, Josh at Gate 1): on the four real mirrors the classes are allow-listed as known, each reason "Known, not yet decided (SPB-177)... under SPB-173" — Titan Time `tt-first-task-none`, WebCoQuote's 13, Ameristar's 2 (in each mirror's `test/orphan-classes.allow.json`). Their quick checks are no longer red on them; this ticket replaces each placeholder reason with a decision (style, strip, or a real reason).

Evidence 2026-11-05: 16 classes decided (planning/reviews/spb-173-evidence/decisions.txt; test output per mirror there). TT ui 59c2233 + correction (pushed); Ameristar mirror 0bdbb4e + correction (pushed); WebCoQuote ui 98f6030 (committed by the working agent to the mirror's local repo, which has no remote - flagged to Josh, since WebCoQuote tooling is never committed); the review correction is left uncommitted in that working tree; nothing in Sales-main. No theme or model change needed. Fresh-context review verified placements and rules; it found logo-container's 'Atlas template' premise false (now strip) and several sources mis-named - all corrected by the orchestrator; tests 3/3 in each mirror after. Strips filed as SPB-205 (WebCoQuote, six classes); client-added mx- classes as SPB-206.
