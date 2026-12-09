---
id: SPB-071
title: Use the connection on 11.17 for what used to need a workaround — layouts, snippets, Java actions, JSON mappings, security
type: story
status: backlog
priority: P2
epic: SPB-066
estimate: L
assignee: josh
labels: []
depends_on: [SPB-067]
requested_by: 
---

# SPB-071 — Use the connection on 11.17 for what used to need a workaround — layouts, snippets, Java actions, JSON mappings, security

## Context

11.17's connection supports layouts, snippets, building blocks, Java actions (plus compile_java), JSON structures, import and export mappings, project and module security, menus and delete-document. Today these go through the model service, the scaffold-page route or a Josh step.

## Acceptance criteria

- [ ] On 11.17 Claude creates and changes a layout and a snippet itself; mendix-layouts says so (the paste route stays for 11.12/11.15)
- [ ] On 11.17 Claude creates a Java action, changes its definition, and compiles with `compile_java`
- [ ] On 11.17 JSON structures and import/export mappings go over the connection, or the old route stays with the reason recorded
- [ ] On 11.17 module roles on a user role and access rules change over the connection, or the old route stays with the reason recorded
- [ ] access-rules.mjs plans 11.17 updates (moved from SPB-067), proven on `throwaway-1117`
- [ ] Each result is in tested-limits' 11.17 section with the probe that proved it

## Notes
