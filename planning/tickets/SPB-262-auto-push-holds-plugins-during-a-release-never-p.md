---
id: SPB-262
title: Auto-push holds plugins/ during a release, never pushes tags, and reads a BOM settings file (twin of studio-agentic SAG-087 and SAG-039)
type: task
status: in-progress
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, auto-push]
depends_on: []
requested_by: 
---

# SPB-262 — Auto-push holds plugins/ during a release, never pushes tags, and reads a BOM settings file (twin of studio-agentic SAG-087 and SAG-039)

## Context

Twin of studio-agentic SAG-168 (C:\Users\Josh\code\JoshNorris-Titan\studio-agentic, planning/tickets/SAG-168-*.md), per studio-agentic's planning/decisions/2026-11-06-shared-package.md ('Until then': a fix to a copied piece files a twin in the other repository). studio-agentic 0.7.0 (SAG-087 and its two review rounds; SAG-039's BOM case) changed its auto-push.mjs: plugins/ is held during a release (.claude/state/release.lock with a 24 h cap and a pid, or a plugin.json version differing between the working tree, HEAD and the upstream), the push names the branch only with --no-follow-tags, a detached HEAD does nothing, status and diffs use --no-renames so a rename into or out of plugins/ is held whole, unpushed commits touching plugins/ are held from the push, and the settings file is read with a UTF-8 or UTF-16 byte-order mark. mendix-agentic's plugins/mendix-agentic/hooks/auto-push.mjs has none of it, and this repository backs itself up with that hook (.claude/settings.json, --enabled), so a release in progress here can be committed as an Auto-update and pushed half done, or a tag pushed early by push.followTags.

## Acceptance criteria

- [ ] auto-push.mjs holds plugins/ while .claude/state/release.lock is valid or stale (24 h cap, pid alive, readable started time not in the future), or while a plugins/*/.claude-plugin/plugin.json version differs between the working tree, HEAD and the upstream (origin/HEAD or origin/main with no upstream); a path under plugins/ staged by hand is unstaged, and a staged rename into or out of plugins/ is held whole
- [ ] Unpushed commits that touch plugins/ are not pushed while plugins/ is held, and the message names them
- [ ] The push names the branch only (refs/heads/<b>:refs/heads/<b>) with --no-follow-tags; a detached HEAD commits and pushes nothing; status and diffs read with --no-renames
- [ ] The settings file (.claude/mendix-project.json) is read with a UTF-8 or UTF-16 LE/BE byte-order mark, through the suite's one settings reader
- [ ] A release-lock helper (.claude/lib/release-lock.mjs start/end/show) is in this repository and the README's release steps take the lock first and remove it last
- [ ] Tests ported from studio-agentic's auto-push-release.test.mjs (SAG-087 and both review rounds) and its SAG-039 BOM case pass here
- [ ] Shipped in a mendix-agentic release with a CHANGELOG entry; studio-agentic SAG-168 is told the id and release

## Notes
