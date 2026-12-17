# srv.sh <bare> <file> <text>: one commit on the bare's main, made with git plumbing (someone else's push)
export GIT_DIR=$1 GIT_INDEX_FILE=$(mktemp -u); git read-tree main
b=$(printf '%s\n' "$3" | git hash-object -w --stdin); git update-index --add --cacheinfo 100644 $b "$2"
c=$(git commit-tree $(git write-tree) -p main -m "server: $2"); git update-ref refs/heads/main $c; rm -f $GIT_INDEX_FILE; echo "server main now $c"
