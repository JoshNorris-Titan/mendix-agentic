# Logs the box's memory and the Studio Pro / node / java processes every 15 s (load test, 2026-12-11).
param([string]$Out = "$PSScriptRoot\memlog.csv")
if (-not (Test-Path $Out)) { "time,inUseGB,commitGB,studioPro,studioProGB,java,javaGB,node,nodeGB" | Out-File $Out -Encoding utf8 }
while ($true) {
  $os = Get-CimInstance Win32_OperatingSystem
  $use = [math]::Round(($os.TotalVisibleMemorySize - $os.FreePhysicalMemory)/1MB,2)
  $com = [math]::Round(($os.TotalVirtualMemorySize - $os.FreeVirtualMemory)/1MB,2)
  $g = { param($n) $p = @(Get-Process $n -ErrorAction SilentlyContinue); "$($p.Count),$([math]::Round((($p | Measure-Object WorkingSet64 -Sum).Sum)/1GB,2))" }
  "$(Get-Date -Format s),$use,$com,$(& $g studiopro),$(& $g java),$(& $g node)" | Out-File $Out -Append -Encoding utf8
  Start-Sleep 15
}
