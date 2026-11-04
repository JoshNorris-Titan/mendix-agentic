#!/bin/sh
# PARENT SHIM -> <checkout>/.claude/hooks/pre-write-checkpoint.sh
#
# The management home is not a git repo, so the real hook's `cd "$CLAUDE_PROJECT_DIR";
# git stash create` finds nothing to stash and its `|| exit 0` swallows the failure --
# the silent no-checkpoint the README warns about. This resolves the checkout from
# instances.json and runs the real hook against it, so a parent session gets the same
# restore point a checkout session does.
#
# Fail-OPEN (never blocks a write) but never SILENT: if the checkout cannot be
# resolved, say so loudly, because "no message" is what made the original dangerous.
set -u

HOOK_DIR="$(cd "$(dirname "$0")" && pwd)"
CHECKOUT="$(python "$HOOK_DIR/tt-checkout.py" 2>/dev/null || true)"

if [ -z "${CHECKOUT:-}" ]; then
  echo "pre-write: NO CHECKPOINT TAKEN -- cannot resolve the checkout from instances.json." 1>&2
  echo "  This write will land in Studio Pro's in-memory model with no restore point." 1>&2
  echo "  Diagnose with: python \"$HOOK_DIR/tt-checkout.py\"" 1>&2
  exit 0
fi

CLAUDE_PROJECT_DIR="$CHECKOUT"
export CLAUDE_PROJECT_DIR
exec sh "$CHECKOUT/.claude/hooks/pre-write-checkpoint.sh"
