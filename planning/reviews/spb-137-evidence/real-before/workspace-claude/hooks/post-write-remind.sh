#!/bin/sh
# PARENT SHIM -> <checkout>/.claude/hooks/post-write-remind.sh
#
# The real hook pipes the PostToolUse payload into tools/mirror_hint.py, resolved
# relative to its own directory. Copied to the parent that path does not exist and
# `|| true` hides it, so the mirror warning silently stops firing. Delegating instead
# keeps mirror_hint.py in the checkout, where its own REPO = dirname(dirname(__file__))
# still resolves correctly.
#
# exec preserves stdin, so the payload reaches the real hook unread.
set -u

HOOK_DIR="$(cd "$(dirname "$0")" && pwd)"
CHECKOUT="$(python "$HOOK_DIR/tt-checkout.py" 2>/dev/null || true)"

if [ -z "${CHECKOUT:-}" ]; then
  echo "post-write: change is LIVE but UNSAVED in Studio Pro." 1>&2
  echo "  (mirror check SKIPPED -- cannot resolve the checkout from instances.json)" 1>&2
  echo "  - validate with mcp__mendix__ped_check_errors (in-memory; disk reads are stale)" 1>&2
  echo "  - do NOT save or run the app yourself -- Josh presses Ctrl+S / F5" 1>&2
  exit 0
fi

CLAUDE_PROJECT_DIR="$CHECKOUT"
export CLAUDE_PROJECT_DIR
exec sh "$CHECKOUT/.claude/hooks/post-write-remind.sh"
