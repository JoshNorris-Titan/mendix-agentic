$ErrorActionPreference='Continue'
$c='C:\Users\Josh\.claude\plugins\cache\mendix-agentic'
node C:\Users\Josh\AppData\Local\Temp\s220-json.js
$dirs=@("$c\mendix-agentic\2.8.1","$c\mendix-agentic\2.13.0","$c\mendix-agentic\2.25.0","$c\mendix-agentic\2.32.0","$c\mendix-agentic\2.34.1","$c\mendix-agentic\2.21.0","$c\mendix-starter\2.1.0",
 'C:\Users\Josh\.claude-accounts\merger\plugins\cache\mendix-agentic\mendix-agentic\2.32.0',
 'C:\Users\Josh\.claude-accounts\personal\plugins\marketplaces\mendix-agentic',
 "$env:LOCALAPPDATA\spb-box\kickoff",'C:\Users\Josh\spb-box')
foreach($d in $dirs){ if(Test-Path $d){ Remove-Item -LiteralPath $d -Recurse -Force -ErrorAction Continue; "deleted $d : gone=$(-not (Test-Path $d))" } else { "missing $d" } }
$p='C:\Users\Josh\Desktop\SPB-208-laptop-uncommitted.patch'
if(Test-Path $p){ (Get-FileHash $p).Hash; Remove-Item -LiteralPath $p -Force; "deleted $p : gone=$(-not (Test-Path $p))" }
$r='C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic'
git -C $r stash list
$s = git -C $r stash list | Select-String 'SPB-208: laptop uncommitted changes'
if($s -and ($s.Line -like 'stash@{0}:*')){ git -C $r stash drop 'stash@{0}' } else { "stash not at {0}; left alone" }
'after:'; git -C $r stash list
'spb-box left:'; Get-ChildItem "$env:LOCALAPPDATA\spb-box" -Force -ErrorAction SilentlyContinue | % Name
