# suspend or resume a process (the 11.17 Studio Pro this agent opened), optionally after a delay
param([Parameter(Mandatory)][int]$ProcId, [ValidateSet('suspend', 'resume')][string]$Do = 'resume', [int]$AfterSec = 0)
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Susp {
  [DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr h);
  [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr h);
}
'@
if ($AfterSec) { Start-Sleep -Seconds $AfterSec }
$p = Get-Process -Id $ProcId
if ($p.ProcessName -ne 'studiopro' -or $p.Path -notlike '*11.17.0*') { throw "not the 11.17 Studio Pro" }
$r = if ($Do -eq 'suspend') { [Susp]::NtSuspendProcess($p.Handle) } else { [Susp]::NtResumeProcess($p.Handle) }
"$(Get-Date -Format HH:mm:ss.fff) $Do $ProcId -> $r"
