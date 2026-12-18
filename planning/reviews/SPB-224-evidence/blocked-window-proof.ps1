# SPB-224 proof: sign-in-box.ps1 against WPF test windows of its own (SPB-118's review-probe window, now the suite's
# test fixture test/fixtures/blocked-wpf-window.ps1), the old script (before SPB-224) and the new one side by side.
# Never touches Studio Pro: each probe gets a fake .mpr.lock naming the test window's process and -ProcessName powershell.
# Nothing is clicked, typed or suspended; a "blocked" window's UI thread sleeps (busy), the process keeps running.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File blocked-window-proof.ps1 -New <plugin dir> -Old <old plugin dir>
param([Parameter(Mandatory)][string]$New, [Parameter(Mandatory)][string]$Old, [int]$BlockSec = 120)
$ErrorActionPreference = 'Stop'
$fixture = Join-Path $New 'test\fixtures\blocked-wpf-window.ps1'
$tmp = Join-Path $env:TEMP "spb224-$PID"; New-Item -ItemType Directory -Force $tmp | Out-Null
$started = @()
function Start-TestWindow($name, $title, $text) {
  $info = Join-Path $tmp "$name.info"; $flag = Join-Path $tmp "$name.flag"
  $a = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$fixture`"", '-Title', "`"$title`"", '-Text', "`"$text`"", '-Info', "`"$info`"", '-BlockFlag', "`"$flag`"", '-BlockSec', $BlockSec, '-LifeSec', 400)
  $pr = Start-Process powershell -ArgumentList $a -PassThru -WindowStyle Hidden
  $script:started += $pr
  for ($i = 0; $i -lt 80 -and -not (Test-Path $info); $i++) { Start-Sleep -Milliseconds 250 }
  $mpr = Join-Path $tmp "$name.mpr"; @{ ProcessId = $pr.Id } | ConvertTo-Json | Set-Content "$mpr.lock"
  [pscustomobject]@{ Name = $name; Pid = $pr.Id; Flag = $flag; Mpr = $mpr }
}
$probeJob = { param($dir, $mpr) $sw = [Diagnostics.Stopwatch]::StartNew(); $o = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $dir 'lib\sign-in-box.ps1') -Mpr $mpr -ProcessName powershell; "$o  ($([math]::Round($sw.Elapsed.TotalSeconds, 1)) s)" }
function Probe($dir, $mpr) { & $probeJob $dir $mpr }
try {
  "== SPB-224 proof, $(Get-Date -Format 'yyyy-MM-dd HH:mm'), $env:COMPUTERNAME; block $BlockSec s"
  $box = Start-TestWindow 'box' 'Sign In' 'Please enter the username and password for the version control server'
  $plain = Start-TestWindow 'plain' 'Stand-in Studio Pro' 'Nothing to sign in to'
  "-- responsive windows"
  "box window,   old: $(Probe $Old $box.Mpr)"
  "box window,   new: $(Probe $New $box.Mpr)"
  "plain window, old: $(Probe $Old $plain.Mpr)"
  "plain window, new: $(Probe $New $plain.Mpr)"
  # A: blocked 7 s before the look (Windows already counts it as not responding)
  Set-Content $box.Flag x; Start-Sleep -Seconds 7
  "-- A: the box window's UI thread blocked 7 s before the look (old and new probes at the same time)"
  $j = @((Start-Job $probeJob -ArgumentList $Old, $box.Mpr), (Start-Job $probeJob -ArgumentList $New, $box.Mpr))
  $null = Wait-Job $j -Timeout 170
  "A old [$($j[0].State)]: $(Receive-Job $j[0])"
  "A new [$($j[1].State)]: $(Receive-Job $j[1])"
  $j | Remove-Job -Force
  # B: blocked 1 s before the look (the review probe's case: Windows doesn't count it as hung yet when the look starts)
  $box2 = Start-TestWindow 'box2' 'Sign In' 'Please enter the username and password for the version control server'
  "box2 responsive, new: $(Probe $New $box2.Mpr)"
  Set-Content $box2.Flag x; Start-Sleep -Seconds 1
  "-- B: the box window's UI thread blocked 1 s before the look (old and new probes at the same time)"
  $j = @((Start-Job $probeJob -ArgumentList $Old, $box2.Mpr), (Start-Job $probeJob -ArgumentList $New, $box2.Mpr))
  $null = Wait-Job $j -Timeout 170
  "B old [$($j[0].State)]: $(Receive-Job $j[0])"
  "B new [$($j[1].State)]: $(Receive-Job $j[1])"
  $j | Remove-Job -Force
  "test windows still running (never suspended): $(@($started | Where-Object { -not $_.HasExited }).Count) of $($started.Count)"
} finally {
  foreach ($pr in $started) { if (-not $pr.HasExited) { Stop-Process -Id $pr.Id -Force -ErrorAction SilentlyContinue } }   # only the windows this script started
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  "closed: $(@($started | ForEach-Object { $_.Refresh(); $_.HasExited }) -join ',')"
}
