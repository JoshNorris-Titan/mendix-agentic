---
id: SPB-190
title: Upgrade Marketplace modules from a session and clean up what breaks
type: story
status: backlog
priority: P3
epic: 
estimate: L
assignee: josh
labels: [upgrades, concord-ideas]
depends_on: []
requested_by: 
---

# SPB-190 — Upgrade Marketplace modules from a session and clean up what breaks

## Context

Josh asked for this on 2026-12-17 after comparing the suite with Concord (Mendix's Studio Pro add-on for coding agents). Mendix says Concord can "update a Marketplace module and clean up what breaks". The suite has no route for it: Claude can install a module through the connection (`install_marketplace_module`), and a restore point is taken first, but nothing lists which modules are behind, protects changes made inside a module, or works through the errors an update leaves.

Without it, module updates stay a by-hand job in Studio Pro, and changes a project made inside a Marketplace module can be lost without anyone noticing.

## Acceptance criteria

- [ ] On request, Claude lists the app's Marketplace modules with the installed version, the newest version that works on the project's Studio Pro, and which are behind; this step changes nothing
- [ ] Before an update, the plan names any changes the project made inside that module (`docs/marketplace-patches.md` where the project keeps one, and a comparison with the original module) and says how each will be carried over
- [ ] Claude updates one module at a time, only after Josh approves the plan, with a restore point before each
- [ ] After each update, the whole-app error check is compared with the one from before, the new errors are fixed, and anything left is listed for a person with the document and the reason
- [ ] An update that can't be finished is put back, and the app matches its state from before
- [ ] Proven on a proof copy with a module that breaks something and a module the project had changed, on each Studio Pro version the release claims
- [ ] The authoring guide, `tested-limits.md`, the changelog and the plugin tests cover it, and it ships as a plugin release

## Notes

- **Check first:** whether `install_marketplace_module` updates a module that is already there, or only adds one. Its update behaviour isn't recorded in `tested-limits.md`. If it only adds, find another route or make that click Josh's step.
- Known: an install can time out and still land, so re-read before trying again (`tested-limits.md`, seen on Ameristar Orion X).
- Known: `mx show-module-version` reads a module's version. `mx module-import` and `mx update-widgets` write the model from the command line, which the safety floor doesn't allow; that decision is in the Studio Pro version ticket.
- The Marketplace may need a sign-in or a personal access token for version lists. Concord uses an optional Mendix token for this.
- Concord's claims are from Mendix's post of 2026-11-03 (https://www.mendix.com/blog/bring-your-own-agent-to-studio-pro-meet-concord/). We haven't tested them.
