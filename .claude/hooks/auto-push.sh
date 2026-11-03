#!/bin/sh
# Stand-in for sessions that started before the backup moved into the plugin
# (.claude/settings.json now calls plugins/mendix-agentic/hooks/auto-push.mjs directly). Safe to delete
# once no session from 2026-10-22 or earlier is still open.
exec node "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}/plugins/mendix-agentic/hooks/auto-push.mjs" --enabled
