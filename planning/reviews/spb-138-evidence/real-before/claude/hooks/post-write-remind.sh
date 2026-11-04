#!/bin/sh
# PostToolUse reminder for WebCoQuote — fires after a model-mutating Studio Pro MCP tool.
#
# The correct validator under MCP-primary is ped_check_errors — it validates Studio Pro's
# in-memory model, so it sees the unsaved edit. A hook cannot call an MCP tool, so this nudges.
# Fail-open, never blocks.
set -u
cat >/dev/null 2>&1 || true

echo "post-write: change is LIVE but UNSAVED in Studio Pro." 1>&2
echo "  - validate with mcp__mendix__ped_check_errors (in-memory; 'mx check' reads stale disk)" 1>&2
echo "  - do NOT save or run the app yourself — Josh presses Ctrl+S / F5" 1>&2
echo "  - any disk-based read (mxcli SHOW/DESCRIBE/lint/oql, catalog, git diff) is STALE until he does" 1>&2
exit 0
