#!/bin/sh
# PostToolUse reminder for Titan Time — fires after a model-mutating Studio Pro MCP tool.
#
# Replaces the old post-exec-validate.sh (`mx check` after `mxcli exec`), which can never fire
# again: there is no `mxcli exec` on this project, and `mx check` reads the DISK, which does not
# yet contain the change.
#
# The correct validator under MCP-primary is ped_check_errors — it validates Studio Pro's
# in-memory model, so it sees the unsaved edit. A hook cannot call an MCP tool, so this nudges.
# Fail-open, never blocks.
#
# It also carries the ONLY pre-save mirror warning. tools/check_mirrors.py reads a
# build, so it cannot see an unsaved edit; this can, by matching the page name in
# the tool payload against tools/mirrored-regions.json.
set -u

# Consume stdin once (the PostToolUse payload) and hand it to the mirror check.
# Everything here is best-effort: a missing python, a missing manifest or a
# malformed payload must never turn into a failed edit.
HOOK_DIR="$(cd "$(dirname "$0")" && pwd)"
PAYLOAD="$(cat 2>/dev/null || true)"
# stderr is NOT redirected here: the reminder itself is written to stderr, which is
# the channel a hook's feedback reaches the agent on. Guard on python existing
# instead, so a machine without it stays silent rather than noisy.
if [ -n "${PAYLOAD:-}" ] && command -v python >/dev/null 2>&1; then
  printf '%s' "$PAYLOAD" | python "$HOOK_DIR/../../tools/mirror_hint.py" || true
fi

echo "post-write: change is LIVE but UNSAVED in Studio Pro." 1>&2
echo "  - validate with mcp__mendix__ped_check_errors (in-memory; 'mx check' reads stale disk)" 1>&2
echo "  - do NOT save or run the app yourself — Josh presses Ctrl+S / F5" 1>&2
echo "  - any disk-based read (mxcli SHOW/DESCRIBE/lint/oql, catalog, git diff) is STALE until he does" 1>&2
exit 0
