#!/bin/sh
# Stop hook: commit anything changed in this repo and push it to origin.
# Runs at the end of every Claude turn. Never blocks the session: every failure is
# reported on stderr and the hook still exits 0.

cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0

if [ -n "$(git status --porcelain)" ]; then
  git add -A
  changed=$(git diff --cached --name-only | head -5 | tr '\n' ' ')
  git commit -q -m "Auto-update: ${changed}" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" \
    || { echo "auto-push: commit failed" >&2; exit 0; }
fi

# Push whenever the branch is ahead of its upstream (covers commits made by hand too).
branch=$(git rev-parse --abbrev-ref HEAD)
if ! git rev-parse --verify -q "origin/$branch" >/dev/null || [ -n "$(git log "origin/$branch..HEAD" --oneline 2>/dev/null)" ]; then
  git push -q -u origin "$branch" 2>&1 >/dev/null | grep -v '^$' >&2 || true
fi
exit 0
