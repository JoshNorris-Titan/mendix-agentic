# SPB-278: keeps everything a hands-off test run starts in one Windows job object, and ends it. What a process in the job
# starts is in it too, however short-lived the one between was and whatever its command line or environment says (Git Bash's
# programs have neither a parent to follow nor the environment they were given), and it can't leave: the job doesn't allow it.
# So whose a process is, is a fact Windows keeps, not a guess. A job made inside it (session.ps1's, node's) is part of it.
#   -Run <name> -Owner <pid> -Command64 <command line> -Limit <seconds> -Died <file>
#        makes the job, runs the command in it, and exits with the command's exit code (97: ended at the limit; 98: the owner,
#        the command that started this, was gone: the time goes in the file; 96: the command ended well, but something it left couldn't be ended). Whatever is still in the job then is ended. This process stays outside the job and holds
#        the only lasting handle to it: if this is killed Windows ends the job, so when no job of that name exists nothing of the run is left.
#   -Stop <name> [-Keep <pid>]   ends what is in the job, but for that process; "none" when there is no such job (it ended, or Windows was restarted)
#   -List                        every process as JSON: pid, parent, name, cmd, at (start, ms)
#   -These <pid:at,pid:at>       stops each one only if it is still the process that started then (a pid is used again)
# The test app's Studio Pro: from an elevated terminal the suite opens it through the task scheduler, and it isn't in the job;
# from a normal one it is started directly, and it is, with the app's Java. So a run that ends by itself closes it the suite's
# way before it ends what is in the job. When the run is killed, stopped or out of time it is ended hard with the rest, a save
# half done or not: the test app is put back as it was found, so nothing in it is worth waiting for.
param([string]$Run = '', [string]$Stop = '', [switch]$List, [string]$These = '', [int]$Owner, [string]$Command64, [double]$Limit = 0, [string]$Died = '', [int]$Keep = 0, [double]$Grace = 60, [double]$Seconds = 120)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -TypeDefinition @"
using System; using System.ComponentModel; using System.Runtime.InteropServices; using System.Text;
public static class RunJob {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Startup { public int cb; public string a, desktop, title; public int x, y, w, h, cx, cy, fill, flags; public short show, b; public IntPtr c, stdin, stdout, stderr; }
  [StructLayout(LayoutKind.Sequential)] struct Made { public IntPtr process, thread; public int pid, tid; }
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attrs, string name);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr OpenJobObject(uint access, bool inherit, string name);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int cls, byte[] info, int size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool QueryInformationJobObject(IntPtr job, int cls, byte[] info, int size, IntPtr got);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool TerminateJobObject(IntPtr job, uint code);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool yes);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr a, IntPtr b, bool inherit, uint flags, IntPtr env, string dir, ref Startup s, out Made made);
  [DllImport("kernel32.dll", SetLastError = true)] static extern uint ResumeThread(IntPtr thread);
  [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h, out long made, out long ended, out long kernel, out long user);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool TerminateProcess(IntPtr h, uint code);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out int code);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  static Exception Last(string what) { return new Exception(what + ": " + new Win32Exception(Marshal.GetLastWin32Error()).Message); }
  // ended with its last handle (0x2000), and none of the limits that let a process leave it
  public static IntPtr Make(string name) {
    IntPtr job = CreateJobObject(IntPtr.Zero, name); if (job == IntPtr.Zero) throw Last("the run's job couldn't be made");
    if (Marshal.GetLastWin32Error() == 183) throw new Exception("there is a job called " + name + " already");
    byte[] limits = new byte[144]; BitConverter.GetBytes(0x2000).CopyTo(limits, 16);
    if (!SetInformationJobObject(job, 9, limits, limits.Length)) throw Last("the run's job couldn't be set up"); return job;
  }
  // zero only when Windows says there is none; not being let in isn't that
  public static IntPtr Open(string name) { IntPtr job = OpenJobObject(0x1F001F, false, name); if (job == IntPtr.Zero && Marshal.GetLastWin32Error() != 2) throw Last("the run's job couldn't be opened"); return job; }
  // in the job before its first instruction
  public static IntPtr Start(IntPtr job, string cmd) {
    Startup s = new Startup(); s.cb = Marshal.SizeOf(typeof(Startup)); s.flags = 0x100; s.stdin = GetStdHandle(-10); s.stdout = GetStdHandle(-11); s.stderr = GetStdHandle(-12); Made m;
    if (!CreateProcess(null, new StringBuilder(cmd), IntPtr.Zero, IntPtr.Zero, true, 0x08000004, IntPtr.Zero, null, ref s, out m)) throw Last("the run couldn't be started");
    if (!AssignProcessToJobObject(job, m.process)) { Exception e = Last("the run couldn't be put in its job"); TerminateProcess(m.process, 1); throw e; }
    ResumeThread(m.thread); CloseHandle(m.thread); return m.process;
  }
  public static int[] Members(IntPtr job) {
    byte[] b = new byte[8 + 8192 * 8]; if (!QueryInformationJobObject(job, 3, b, b.Length, IntPtr.Zero)) throw Last("the run's processes couldn't be listed");
    int[] ids = new int[BitConverter.ToInt32(b, 4)]; for (int i = 0; i < ids.Length; i++) ids[i] = (int)BitConverter.ToInt64(b, 8 + i * 8); return ids;
  }
  public static int Active(IntPtr job) { byte[] b = new byte[48]; if (!QueryInformationJobObject(job, 1, b, b.Length, IntPtr.Zero)) throw Last("the run's processes couldn't be counted"); return BitConverter.ToInt32(b, 40); }
  public static void End(IntPtr job) { if (!TerminateJobObject(job, 1)) throw Last("the run's job couldn't be ended"); }
  static long At(IntPtr h) { long made, a, b, c; return GetProcessTimes(h, out made, out a, out b, out c) ? made / 10000 - 11644473600000L : 0; }
  static string Kill(IntPtr h) { if (WaitForSingleObject(h, 0) == 0) return "gone"; return TerminateProcess(h, 1) && WaitForSingleObject(h, 5000) == 0 ? "stopped" : "refused"; }
  // the handle is taken first, so what is asked about is what is stopped
  public static string StopMember(IntPtr job, int pid) {
    IntPtr h = OpenProcess(0x00101001, false, pid); if (h == IntPtr.Zero) return Marshal.GetLastWin32Error() == 87 ? "gone" : "refused";
    try { bool yes; return !IsProcessInJob(h, job, out yes) ? "refused" : yes ? Kill(h) : "another process"; } finally { CloseHandle(h); }
  }
  public static string StopAt(int pid, long at) {
    IntPtr h = OpenProcess(0x00101001, false, pid); if (h == IntPtr.Zero) return Marshal.GetLastWin32Error() == 87 ? "gone" : "refused";
    try { long is_ = At(h); return is_ == 0 ? "refused" : Math.Abs(is_ - at) > 2 ? "another process" : Kill(h); } finally { CloseHandle(h); }
  }
  // the process that started this one: started before it, or it is another that has its pid since. Zero: gone
  public static IntPtr Before(int pid, int self) {
    IntPtr h = OpenProcess(0x00101000, false, pid), me = OpenProcess(0x1000, false, self); if (h == IntPtr.Zero) return h;
    long mine = At(me); CloseHandle(me); if (At(h) <= mine) return h; CloseHandle(h); return IntPtr.Zero;
  }
  public static bool Ended(IntPtr h, uint ms) { return WaitForSingleObject(h, ms) == 0; }
  public static int Code(IntPtr h) { int code; return GetExitCodeProcess(h, out code) ? code : -1; }
}
"@
function Read-All { @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.CreationDate }) }
# Ends what is in the job. Hooks (saving a session's history as it ends) and git, with what they started, get the grace to
# finish by themselves: stopped half way they leave something locked. Then the job is ended as one, and it is only done when
# Windows counts nothing in it; with -Keep (the run ends its own) that process and this one stay, and two looks must find no other.
function Stop-Members($job, [int]$keep, [double]$grace, [double]$seconds) {
  $t0 = Get-Date; $clear = 0; $why = @{}
  while ($true) {
    $spent = ((Get-Date) - $t0).TotalSeconds; $in = @{}; foreach ($i in [RunJob]::Members($job)) { $in[$i] = $true }
    $by = @{}; foreach ($p in Read-All) { $by[[int]$p.ProcessId] = $p }
    # one that ended in between isn't in the list of processes; one that began since is found by the next look
    $left = @($in.Keys | Where-Object { $_ -notin $keep, $PID -and $by[$_] } | ForEach-Object { $by[$_] } | Where-Object { $_.ParentProcessId -ne $PID -and -not ($keep -and $_.Name -eq 'conhost.exe' -and $_.ParentProcessId -eq $keep) })
    $waits = @($left | Where-Object { $q = $_; $n = 0; $yes = $false; while ($q -and $n++ -lt 50 -and $in[[int]$q.ProcessId]) { if ($q.Name -match '^git(-[\w-]+)?\.exe$' -or $q.CommandLine -match '[\\/]\.claude[\\/](.+[\\/])?hooks[\\/]') { $yes = $true; break }; $q = $by[[int]$q.ParentProcessId] }; $yes })
    if (-not $keep -and ($spent -gt $grace -or -not $waits.Count)) {
      foreach ($p in $left) { "$($p.Name) $($p.ProcessId) stopped with the run's job" }
      [RunJob]::End($job); for ($i = 0; [RunJob]::Active($job) -gt 0; $i++) { if ($i -gt 100) { throw "these wouldn't stop: $(([RunJob]::Members($job)) -join ', ')" }; Start-Sleep -Milliseconds 200 }
      return
    }
    if (-not $left.Count) { if (++$clear -ge 2) { return }; Start-Sleep -Milliseconds 500; continue }
    $clear = 0
    if ($spent -gt $seconds) { throw "these wouldn't stop: $(($left | ForEach-Object { "$($_.Name) $($_.ProcessId) $($why[[int]$_.ProcessId])".Trim() }) -join ', ')" }
    $now = @($left | Where-Object { $spent -gt $grace -or $_ -notin $waits } | Sort-Object CreationDate)
    foreach ($p in $now) { $r = [RunJob]::StopMember($job, $p.ProcessId); $why[[int]$p.ProcessId] = $r; "$($p.Name) $($p.ProcessId) $r" }
    Start-Sleep -Milliseconds $(if ($now.Count) { 300 } else { 1500 })
  }
}
if ($List) { ConvertTo-Json -Compress -InputObject @(Read-All | Where-Object { $_.ProcessId -ne $PID -and $_.ParentProcessId -ne $PID } | ForEach-Object { @{ pid = $_.ProcessId; parent = $_.ParentProcessId; name = $_.Name; cmd = "$($_.CommandLine)"; at = ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } }); exit 0 }
if ($These) { foreach ($x in $These -split ',') { $p, $at = $x -split ':'; "$x $([RunJob]::StopAt([int]$p, [long]$at))" }; exit 0 }
if ($Stop) {
  $job = [RunJob]::Open($Stop); if ($job -eq [IntPtr]::Zero) { 'none'; exit 0 }
  Stop-Members $job $Keep $Grace $Seconds; exit 0
}
if (-not $Run) { throw 'nothing asked for' }
$who = [RunJob]::Before($Owner, $PID); if ($who -eq [IntPtr]::Zero) { exit 98 }
$job = [RunJob]::Make($Run); $p = [RunJob]::Start($job, [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Command64)))
$t0 = Get-Date; $code = $null
while ($null -eq $code) {
  if ([RunJob]::Ended($p, 500)) { $code = [RunJob]::Code($p) }
  elseif ([RunJob]::Ended($who, 0)) { $code = 98; [IO.File]::WriteAllText($Died, "$([DateTimeOffset]::Now.ToUnixTimeMilliseconds())") }
  elseif ($Limit -gt 0 -and ((Get-Date) - $t0).TotalSeconds -gt $Limit) { $code = 97 }
}
# said to nobody when the owner is gone, and that mustn't end this before the job is ended (it would be then, but with no grace)
$said = try { @(Stop-Members $job 0 $Grace $Seconds) } catch { @("$_"); if ($code -eq 0) { $code = 96 } }
if ($code -ne 98) { foreach ($l in $said) { [Console]::Error.WriteLine($l) } }
exit $code
