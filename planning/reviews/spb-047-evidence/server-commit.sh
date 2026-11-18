#!/bin/sh
# usage: server-commit.sh <file-name> <text>  — adds a commit on the throwaway server's main without a checkout
cd "$(dirname "$0")/srvclone" || exit 1
git fetch -q origin
export GIT_INDEX_FILE="$PWD/.git/tmp-index"; rm -f "$GIT_INDEX_FILE"
git read-tree origin/main
blob=$(printf '%s\n' "$2" | git hash-object -w --stdin)
git update-index --add --cacheinfo 100644 "$blob" "$1"
tree=$(git write-tree)
c=$(git commit-tree "$tree" -p origin/main -m "server: $1")
git push -q origin "$c:refs/heads/main" && echo "server main now $c"
