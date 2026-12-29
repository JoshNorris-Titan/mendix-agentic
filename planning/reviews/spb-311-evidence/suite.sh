# suite.sh <repo> <out> [part]: every test file but the screen ones, then those through the queue
R=$1; O=$2; mkdir -p $O; cd $R
SCREEN="convert-ui-search nested-sign-in sign-in-box uia-hung"
non=(); scr=(); for f in plugins/mendix-agentic/test/*.test.mjs plugins/mendix-starter/test/*.test.mjs planning/tools/*.test.mjs; do b=$(basename $f .test.mjs); if [[ " $SCREEN " == *" $b "* ]]; then scr+=($f); else non+=($f); fi; done
date -u > $O/when.txt
if [ "$3" != screen ]; then node --test "${non[@]}" > $O/rest.txt 2>&1; fi
if [ "$3" != rest ]; then node C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/lane.mjs screen SPB-311 -- node --test "${scr[@]}" > $O/screen.txt 2>&1; fi
date -u >> $O/when.txt
grep -hE "^ℹ (tests|pass|fail|skipped|cancelled)" $O/*.txt | tr '\n' ' ' > $O/sum.txt; grep -hE "✖" $O/*.txt | sort -u >> $O/sum.txt; cat $O/sum.txt
