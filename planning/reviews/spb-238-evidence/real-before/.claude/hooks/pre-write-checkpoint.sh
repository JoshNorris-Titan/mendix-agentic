#!/bin/sh
# PreToolUse checkpoint for DataConnect — fires on every MODEL-MUTATING Studio Pro MCP tool
# (ped_create_document, ped_update_document, ped_create_module, pg_patch_page, write_file,
# install_marketplace_module). Registered by tool-name matcher in .claude/settings.json.
#
# Why this matters MORE under MCP-primary: an MCP write lands in Studio Pro's IN-MEMORY model
# and only reaches disk when Josh presses Ctrl+S. Without this, that save is the first time the
# change touches the filesystem — with no restore point anywhere in the path.
#
# Why it matters MORE AGAIN here: DataConnect is embedded as a shared module in other apps
# (Purchasing, …). A bad edit that gets saved and committed propagates on their next update.
#
# NOT `cp .bak`: under MPRv2 the .mpr is only a SQLite INDEX; the model lives in
# mprcontents/*.mxunit. `git stash create` captures BOTH in one commit object, without
# touching the working tree or the current branch.
#
# NOTE: this snapshots the LAST SAVED state. Unsaved Studio Pro edits are not on disk and
# cannot be captured here — Ctrl+Z in Studio Pro is the undo for those.
# Fail-open: never blocks the tool.
set -u

cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
sha="$(git stash create 2>/dev/null)" || exit 0
if [ -n "${sha:-}" ]; then
  printf '%s\n' "$sha" > .mxcli-checkpoint 2>/dev/null || true
  echo "pre-write: checkpoint $sha  (restore: git checkout $sha -- DataConnect.mpr mprcontents/)" 1>&2
else
  echo "pre-write: working tree clean; restore with: git checkout HEAD -- DataConnect.mpr mprcontents/" 1>&2
fi
exit 0
