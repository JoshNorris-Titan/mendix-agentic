cd C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/s299
for v in 11.12.6 11.17.0; do
  bash q.sh ho3-$v.log tidy.mjs $v C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/s299/ho/planning/tools/prove-hands-off.mjs $v --out C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/s299/ev/ho3-$v
  cp -r C:/Users/josh52/AppData/Local/prove-version/$v/hands-off-last C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/s299/ev/ho3-$v/ 2>/dev/null
  tail -n 6 ho3-$v.log | cut -c1-400
done
