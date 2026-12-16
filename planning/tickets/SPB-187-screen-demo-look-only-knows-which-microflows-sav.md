---
id: SPB-187
title: "screen-demo — look only knows which microflows save, from the app's model"
type: spike
status: cancelled
priority: P3
epic: SPB-189
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---

# SPB-187 — screen-demo — look only knows which microflows save, from the app's model

## Context

From SPB-185 (2026-12-15): on Mendix 10/11 the browser sees a microflow call only as an operation id, so a look-only run lets through any call a permitted step starts, even one whose microflow commits on the server. The page code ties each operation id to its widget and action; the app's model says what each microflow does. A spike: can the suite map operation ids to microflows (and whether they commit) from the model or the deployment package, so look only can refuse a saving microflow by what it does rather than by the button's words. Trigger: a look-only recording saves something on dev.

## Acceptance criteria

- [ ] 

## Notes

Cancelled 2026-12-16: Josh dropped all the remaining screen-demo tickets ("Drop all of those screen demo tickets").
