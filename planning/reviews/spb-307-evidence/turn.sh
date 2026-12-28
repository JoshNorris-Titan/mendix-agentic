R=C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-314-generated-files; S=C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/s314
powershell -NoProfile -File $S/close-box.ps1 -Mpr 'C:\Users\josh52\Mendix\throwaway-11.12.9\Throwaway.mpr'
node $R/planning/tools/prove-version.mjs 11.12.9 --restore || exit 1
rm -rf C:/Users/josh52/AppData/Local/prove-version/11.12.9/.claude/state/autonomous
node $S/live.mjs 11.12.9
