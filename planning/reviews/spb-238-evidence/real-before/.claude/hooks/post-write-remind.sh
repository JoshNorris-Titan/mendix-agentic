#!/bin/sh
# PostToolUse reminder for DataConnect — fires after a model-mutating Studio Pro MCP tool.
#
# Replaces the old post-exec-validate.sh (`mx check` after `mxcli exec`), which can never fire
# again: there is no `mxcli exec` on this project, and `mx check` reads the DISK, which does not
# yet contain the change.
#
# The correct validator under MCP-primary is ped_check_errors — it validates Studio Pro's
# in-memory model, so it sees the unsaved edit. A hook cannot call an MCP tool, so this nudges.
# Fail-open, never blocks.
set -u

echo "post-write: change is LIVE but UNSAVED in Studio Pro." 1>&2
echo "  - validate with mcp__mendix__ped_check_errors (in-memory; 'mx check' reads stale disk)" 1>&2
echo "  - do NOT save or run the app yourself — Josh presses Ctrl+S / F5" 1>&2
echo "  - any disk-based read (mxcli SHOW/DESCRIBE/lint/oql, catalog, git diff) is STALE until he does" 1>&2
echo "  - DataConnect is a SHARED module: if you touched the published OData service, an entity" 1>&2
echo "    it exposes, or anything consumed by Purchasing, say so explicitly at handoff" 1>&2
exit 0
