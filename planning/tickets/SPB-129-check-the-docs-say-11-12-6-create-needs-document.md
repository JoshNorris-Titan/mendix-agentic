---
id: SPB-129
title: Check the docs say 11.12.6 create needs documentContent on every document and plain-string enum captions
type: chore
status: in-review
priority: P3
epic: 
estimate: 
assignee: josh
labels: [docs, 11.12]
depends_on: []
requested_by: 
---

# SPB-129 — Check the docs say 11.12.6 create needs documentContent on every document and plain-string enum captions

## Context

Side finding from SPB-089 (capturing refused-create replies on the 11.12.6 throwaway): ped_create_document needs documentContent on every document, and enumeration value captions must be plain strings. Check studio-pro-authoring's docs and tools say so; docs-only if not.

## Acceptance criteria

- [x] studio-pro-authoring's reference (tested-limits.md or the create docs) states both for 11.12.6, or Notes say where it already does

## Notes
- 2026-12-18 (released in mendix-agentic 2.36.0): tested-limits.md (11.12.6 table) and domain-model.md ("Creating the enumeration an attribute uses") say ped_create_document's schema marks documentContent required, so send it (no create without it was captured, so no refusal is quoted), and an enumeration value's caption is a plain string, with SPB-089's exact refusal for a Texts$Text. Review narrowed an overclaim.
