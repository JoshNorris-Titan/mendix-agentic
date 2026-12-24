d() { f=$1; shift; powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/spb278-drive/$f.ps1)" "$@"; }
d drive2 -Name main -Do main
d drive2 -Name worker -Do worker
d drive2 -Name holder -Do holder
d drive2 -Name mid -Do mid
d drive2 -Name close -Do close
d drive2 -Name lock-holder -Do holder -Mode lock -After 4
d drive2 -Name lock-mid -Do mid -Mode lock -After 4
d drive2 -Name lock-main -Do main -Mode lock -After 4
d drive2 -Name c-open -Do ctrlc -At "opening the app" -After 1
d drive2 -Name c-run -Do ctrlc
d drive2 -Name c-close -Do ctrlc -Mode pass -At "closing the app after" -After 0
d drive2 -Name c-judge -Do ctrlc -Mode pass -At "judging the result" -After 0
d drive2 -Name c-put -Do ctrlc -Mode pass -At "putting the app back" -After 0
d drive2 -Name pass -Do nothing -Mode pass -After 0
d drive2 -Name put-mid -Do mid -Mode pass -At "putting the app back" -After 0
d drive2 -Name put-main -Do main -Mode pass -At "putting the app back" -After 0
echo done > C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/spb278-drive/done
