#!/bin/sh
# PARENT SHIM -> <checkout>/.claude/hooks/guard-exec.sh
#
# The real hook is already location-independent: it finds guard-git.py via
# dirname "$0", and its mxcli/docker rules are about this project, not this
# directory. Delegating keeps ONE copy of the rules, in the checkout.
#
# Fail-CLOSED, like the hook it fronts: a guard that cannot run must block, not
# wave the command through. exec preserves stdin.
set -u

HOOK_DIR="$(cd "$(dirname "$0")" && pwd)"
CHECKOUT="$(python "$HOOK_DIR/tt-checkout.py" 2>/dev/null || true)"

if [ -z "${CHECKOUT:-}" ]; then
  echo "BLOCKED: the exec guard cannot run -- no checkout resolved from instances.json." 1>&2
  echo "This guard fails CLOSED. Fix instances.json, or run the session from inside" 1>&2
  echo "the checkout, then retry. Diagnose with: python \"$HOOK_DIR/tt-checkout.py\"" 1>&2
  exit 2
fi

CLAUDE_PROJECT_DIR="$CHECKOUT"
export CLAUDE_PROJECT_DIR
exec sh "$CHECKOUT/.claude/hooks/guard-exec.sh"
