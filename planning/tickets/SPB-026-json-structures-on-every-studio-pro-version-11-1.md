---
id: SPB-026
title: JSON structures on every Studio Pro version — 11.12.6, 11.12.2 and 11.15 alike
type: epic
status: done
priority: P1
epic: 
estimate: 
assignee: josh
labels: [studio-pro, integrations]
depends_on: []
requested_by: 
---

# SPB-026 — JSON structures on every Studio Pro version — 11.12.6, 11.12.2 and 11.15 alike

## Context

Sessions should create JSON structures, and the import/export mappings built on them, on every version the projects use: 11.12.6 (Brookfield), 11.12.2 (Titan Time, WebCoQuote, DataConnect, Purchasing) and 11.15 (Ameristar). Nothing in the repo records whether 11.12.x can; `integrations.md` documents sample-only creation with no version note. Without this, integration tickets on most projects stop for Studio Pro steps or break silently.

**Parity rule (Josh, 2026-11-16):** anything the 11.12 work adds that 11.15 lacks also goes to 11.15. One route on every version, unless a step is proven unneeded on one.

## Acceptance criteria

- [x] SPB-027, SPB-028, SPB-029 and SPB-030 are done

## Notes

Children: SPB-027 probe → SPB-028 route → SPB-029 mappings → SPB-030 release and proof.

SPB-027..030 done 2026-11-16 (suite 2.6.0 released, tag mendix-agentic--v2.6.0). The epic stays open for SPB-031 (merging Brookfield's autonomous-section branch), filed during SPB-030.

**Retro (2026-11-17, closing with SPB-031).**
- **Closed:** SPB-027..031. The JSON structure and mapping route shipped in suite 2.6.0, was proven on the throwaway (11.12.6) and on the Titan Time (11.12.2) and Ameristar (11.15) proof copies, and Brookfield's model service is now on its main (8795). It was confirmed by opening Brookfield through open-app.ps1.
- **Surprise:** open-app.ps1 takes its model port from planning/tools/apps.json, not from the project file, so merging the project change alone didn't switch the service on. The token file also differs from the suite's (SPB-044). The signal was there earlier: apps.json has always repeated per-app ports by hand.
- **Decisions:** planning/decisions/ doesn't exist, so there is nothing to supersede.
- **Ready going on:** SPB-040 and SPB-041 are ready (restructure follow-ups), so the queue isn't dry.
