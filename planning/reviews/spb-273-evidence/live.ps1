$S='C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic-spb273\plugins\mendix-agentic\skills\autonomous\scripts'
$d="$env:ProgramFiles\spb273-probe"; if(Test-Path $d){throw 'exists'}
function WP($a,$x){ $r = if($a -eq 'allow'){powershell -NoProfile -File "$S\allow-windows-prompt.ps1"}elseif($x){powershell -NoProfile -File "$S\windows-prompt.ps1" -Action $a -Programs $x}else{powershell -NoProfile -File "$S\windows-prompt.ps1" -Action $a}; "[$a] exit $LASTEXITCODE"; $r | ? { $_ -match 'BLOCKED|clear|spb273|FAILED|allowed:' -and $_ -notmatch '^(powershell|note)' } | % { "    $_" } }
function Listen($exe,$port){ Start-Process $exe -ArgumentList '-e',"`"require('net').createServer().listen($port,'0.0.0.0');setTimeout(()=>process.exit(),25000)`"" -WindowStyle Hidden; Start-Sleep 3 }
$np=$null
try{
New-Item -ItemType Directory "$d\bin"|Out-Null; Copy-Item 'C:\Program Files\nodejs\node.exe' "$d\node.exe"; Copy-Item 'C:\Program Files\nodejs\node.exe' "$d\bin\java.exe"
WP check
"-- a question about node.exe"; Listen "$d\node.exe" 18961; WP check
# the suite's own Assert-Front, on a window of ours, with the question up
$np=Start-Process charmap -PassThru; Start-Sleep 2
$out = powershell -NoProfile -Command ". '$S\run-app-ui.ps1'; `$p=Get-Process -Id $($np.Id); try { Assert-Front `$p; 'came to the front' } catch { `$_.Exception.Message } finally { Exit-UiInputLock }"; "[Assert-Front] $out"
"-- session start / doctor"; node -e "import('file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic-spb273/plugins/mendix-agentic/lib/windows-prompt.mjs').then(m=>{const t=Date.now();const a=m.promptAtStart();console.log((a||'null').slice(0,60),Date.now()-t,'ms')})"
WP allow; WP check
"-- set-up beforehand for java.exe"; WP rules; WP 'set-up' "$d\bin\java.exe"; Listen "$d\bin\java.exe" 18962; WP check
} finally {
 if($np){Stop-Process -Id $np.Id -ErrorAction SilentlyContinue}
 Get-CimInstance Win32_Process | ? { $_.ExecutablePath -like "$d\*" } | % { Stop-Process -Id $_.ProcessId -Force }
 Get-NetFirewallApplicationFilter | ? { $_.Program -like "$d\*" } | Get-NetFirewallRule | Remove-NetFirewallRule
 Start-Sleep 1; Remove-Item $d -Recurse -Force
 "cleanup: folder $(Test-Path $d), rules $(@(Get-NetFirewallApplicationFilter | ? { $_.Program -like '*spb273*' }).Count), hosts $(@(Get-Process PickerHost -EA SilentlyContinue).Count)"
}
