# SPB-114 test only: waits for the theme module's folder to appear in the fresh app, then suspends that app's Studio Pro
# (the lock file's pid) so it accepts connections but answers nothing, the way the real freezes looked.
$dir = "C:\Users\Josh\Mendix\spb-114-fresh\main\themesource\spb114fresh_theme"
$deadline = (Get-Date).AddMinutes(15)
while (-not (Test-Path $dir) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 200 }
if (-not (Test-Path $dir)) { "$(Get-Date -Format o) gave up: no theme module"; exit 1 }
Start-Sleep -Seconds 1
$id = (Get-Content -Raw "C:\Users\Josh\Mendix\spb-114-fresh\main\SPB114 Fresh.mpr.lock" | ConvertFrom-Json).ProcessId
Add-Type -Namespace W -Name N -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr h);'
$p = Get-Process -Id $id
"$(Get-Date -Format o) theme module seen; suspended studiopro $id -> $([W.N]::NtSuspendProcess($p.Handle))"
