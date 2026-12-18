# Logs when spb-072-proof's App.mpr.lock appears/changes, every second, for up to 15 minutes (SPB-226 evidence).
param([string]$Mpr = 'C:\Users\Josh\Mendix\spb-072-proof\ameristar\App.mpr', [int]$Minutes = 15)
$start = Get-Date; $last = ''
"watch start $($start.ToString('HH:mm:ss.fff')) $Mpr.lock"
while ((Get-Date) -lt $start.AddMinutes($Minutes)) {
  $i = Get-Item -LiteralPath "$Mpr.lock" -Force -ErrorAction SilentlyContinue
  $sp = @(Get-Process studiopro -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*\11.17.0\*' } | ForEach-Object { $_.Id }) -join ','
  $now = if ($i) { "lock present, written $($i.LastWriteTime.ToString('HH:mm:ss.fff')), text: $((Get-Content -LiteralPath "$Mpr.lock" -Raw -ErrorAction SilentlyContinue) -replace '\s+',' ')" } else { 'no lock' }
  $now += " | 11.17 pids: $sp"
  if ($now -ne $last) { "$((Get-Date).ToString('HH:mm:ss.fff')) +$([int]((Get-Date)-$start).TotalSeconds)s  $now"; $last = $now }
  if ($i -and $sp -eq '' -and ((Get-Date) - $start).TotalMinutes -gt 1) { }
  Start-Sleep -Seconds 1
}
"watch end"
