# SPB-093: logs free memory and every Studio Pro's working set (pid:version:MB) every 10 s, for the side-by-side proof.
param([string]$Out = "$PSScriptRoot\memlog.csv")
if (-not (Test-Path $Out)) { "time,freeMB,commitUsedMB,studioPros" | Out-File $Out -Encoding utf8 }
while ($true) {
  $os = Get-CimInstance Win32_OperatingSystem
  $free = [int]($os.FreePhysicalMemory / 1KB)
  $com = [int](($os.TotalVirtualMemorySize - $os.FreeVirtualMemory) / 1KB)
  $sp = @(Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'" | ForEach-Object {
    $v = if ($_.ExecutablePath -match '\\Mendix\\([\d.]+)\\') { $Matches[1] } else { '?' }
    "$($_.ProcessId):$($v):$([int]($_.WorkingSetSize / 1MB))" }) -join ' '
  "$(Get-Date -Format s),$free,$com,$sp" | Out-File $Out -Append -Encoding utf8
  Start-Sleep 10
}
