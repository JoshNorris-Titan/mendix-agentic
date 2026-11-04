#!/bin/sh
# PARENT SHIM -> <checkout>/.claude/hooks/guard-git.py
#
# guard-git.py needs NO porting: it decides from the resolved target, walking up
# from each -C / --git-dir / --work-tree value (and from the payload's own cwd for
# bare git) to the enclosing git root, then asking whether that root holds a *.mpr.
# `git -C main commit` from the parent is therefore judged on what `main` actually
# is, which is exactly the case the README's warning was written about -- that
# defect belonged to the OLD regex guard this file replaced.
#
# Fail-CLOSED. exec preserves stdin.
set -u

HOOK_DIR="$(cd "$(dirname "$0")" && pwd)"
CHECKOUT="$(python "$HOOK_DIR/tt-checkout.py" 2>/dev/null || true)"

if [ -z "${CHECKOUT:-}" ]; then
  echo "BLOCKED: the git guard cannot run -- no checkout resolved from instances.json." 1>&2
  echo "This guard fails CLOSED: unguarded git in a Mendix checkout can commit the" 1>&2
  echo "model or destroy uncommitted work. Diagnose with: python \"$HOOK_DIR/tt-checkout.py\"" 1>&2
  exit 2
fi

CLAUDE_PROJECT_DIR="$CHECKOUT"
export CLAUDE_PROJECT_DIR
exec python "$CHECKOUT/.claude/hooks/guard-git.py"
