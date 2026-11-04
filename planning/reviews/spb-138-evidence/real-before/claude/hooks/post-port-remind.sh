#!/bin/sh
# PostToolUse reminder for WebCoQuote - fires after a Bash/PowerShell command that ran
# `npm run port ... --apply` (translator/port): a real model write over MCP that
# post-write-remind.sh (matched on mcp__mendix__* tools only) never sees.
#
# The hook input is JSON on stdin; the command line is inside it. Match loosely on the raw text:
# the command must mention the port script AND --apply. Anything else exits silently.
# Fail-open, never blocks.
set -u
input=$(cat 2>/dev/null || true)

case "$input" in
  *--apply*) ;;
  *) exit 0 ;;
esac
printf '%s' "$input" | grep -Eq 'run port|scripts/port\.mjs|scripts\+port\.mjs' || exit 0

echo "post-port: 'npm run port --apply' wrote the page to the LIVE model - it is UNSAVED in Studio Pro." 1>&2
echo "  - run mcp__mendix__ped_check_errors now (in-memory; 'mx check' reads stale disk); a new entry is a failure" 1>&2
echo "  - do NOT save or run the app yourself - Josh presses Ctrl+S / F5" 1>&2
echo "  - any disk-based read (mxcli lint/refs, catalog, git diff, npm run sync) is STALE until he does" 1>&2
echo "  - a 'Request timed out' is not a failure: re-read and classify, never re-send" 1>&2
exit 0
