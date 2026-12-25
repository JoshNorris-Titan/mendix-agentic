# q.sh <log> <script> <args...> : one queue entry
S=C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad; log=$1; shift
node $S/lane.mjs screen SPB-299 -- node "$@" > $S/s299/$log 2>&1
