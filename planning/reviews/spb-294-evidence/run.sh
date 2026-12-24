# run.sh <name> <counter> [<aborts to fail>]
S=C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/s294; A=C:/Users/josh52/Mendix/throwaway-11.12.6; i=$1; cd "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ab28e56778f2a3352"
WAS=$(git -C $A config --get mendix.commits-since-gc); git -C $A config mendix.commits-since-gc $2
rm -f $S/stop
powershell -NoProfile -ExecutionPolicy Bypass -File $S/watch.ps1 -Mpr 'C:\Users\josh52\Mendix\throwaway-11.12.6\Throwaway.mpr' -Out $S/windows-$i.txt -Stop $S/stop & P=$!
if [ -n "$3" ]; then node $S/lock.mjs $S/stop $3 > $S/lock-$i.txt 2>&1 & L=$!; fi
node planning/tools/prove-version.mjs 11.12.6 --parts clash --out $S/$i > $S/run-$i.txt 2>&1; echo "exit $?" >> $S/run-$i.txt
touch $S/stop; wait $P $L
if grep -q "NOT PUT BACK" $S/run-$i.txt; then node planning/tools/prove-version.mjs 11.12.6 --restore; fi
git -C $A config mendix.commits-since-gc $WAS
echo "--- $i"; cat $S/run-$i.txt
