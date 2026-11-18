#!/bin/sh
# usage: run-pull.sh <checkout> <rebase|merge>  — issues the guard's pull pass for that workspace, then runs vc.mjs pull there
PLUGIN=C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/plugins/mendix-agentic
cd "$1" || exit 1
node -e "import('file:///$PLUGIN/lib/vc-pass.mjs').then(m => m.issuePass('pull', null, '$2', process.cwd()))"
node "$PLUGIN/skills/version-control/scripts/vc.mjs" pull; echo "exit=$?"
echo "after: ahead/behind $(git rev-list --left-right --count HEAD...@{u}); server $(git ls-remote origin refs/heads/$(git branch --show-current) | cut -c1-10); dirty $(git status --porcelain | wc -l); open: $(ls .git/MERGE_HEAD .git/rebase-merge 2>/dev/null)"
git log --oneline --graph -4
