# SPB-278: the processes on this machine, and which of them carry a test run's mark; or stops some of them.
# Everything a run starts inherits its environment, so the mark (PROVE_HANDS_OFF_RUN=<ticket>) says whose a process is even
# when whatever started it is long gone and its command line says nothing. Only that one mark is looked for in another
# program's environment, and only yes, no or "can't be read" comes back: nothing else in there is kept or printed.
#   -Mark <ticket>             prints JSON: pid, parent, name, cmd, at (start, ms), session, run (true, false, null: can't be read)
#   -Stop <pid:at,pid:at>      stops each one only if it is still the process that started then (a pid is used again)
param([string]$Mark = '', [string]$Stop = '')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class RunMark {
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr h, IntPtr at, byte[] into, IntPtr size, out IntPtr read);
  [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h, out long made, out long ended, out long kernel, out long user);
  [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr h, uint code);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int cls, IntPtr[] info, int size, IntPtr got);
  static byte[] Read(IntPtr h, long at, int size) { byte[] b = new byte[size]; IntPtr n; return ReadProcessMemory(h, new IntPtr(at), b, new IntPtr(size), out n) && n.ToInt64() == size ? b : null; }
  // 1 it carries the mark, 0 it doesn't, -1 it can't be read
  public static int Has(int pid, string mark) {
    IntPtr h = OpenProcess(0x0410, false, pid); if (h == IntPtr.Zero) return -1;
    try {
      IntPtr[] info = new IntPtr[6]; if (NtQueryInformationProcess(h, 0, info, 6 * IntPtr.Size, IntPtr.Zero) != 0 || info[1] == IntPtr.Zero) return -1;
      byte[] p = Read(h, info[1].ToInt64() + 0x20, 8); if (p == null) return -1; long args = BitConverter.ToInt64(p, 0); if (args == 0) return -1;
      byte[] e = Read(h, args + 0x80, 8), s = Read(h, args + 0x3F0, 8); if (e == null || s == null) return -1;
      long size = BitConverter.ToInt64(s, 0); if (size <= 0 || size > 4 * 1024 * 1024) return -1;
      byte[] env = Read(h, BitConverter.ToInt64(e, 0), (int)size); if (env == null) return -1;
      return ("\0" + Encoding.Unicode.GetString(env)).IndexOf("\0" + mark + "\0", StringComparison.Ordinal) >= 0 ? 1 : 0;
    } finally { CloseHandle(h); }
  }
  // the handle is taken first, so what is compared is what is stopped
  public static string Stop(int pid, long at) {
    IntPtr h = OpenProcess(0x00101001, false, pid); if (h == IntPtr.Zero) return Marshal.GetLastWin32Error() == 87 ? "gone" : "refused";
    try {
      long made, a, b, c; if (!GetProcessTimes(h, out made, out a, out b, out c)) return "refused";
      if (Math.Abs(made / 10000 - 11644473600000L - at) > 2) return "another process";
      if (WaitForSingleObject(h, 0) == 0) return "gone";
      return TerminateProcess(h, 1) && WaitForSingleObject(h, 5000) == 0 ? "stopped" : "refused";
    } finally { CloseHandle(h); }
  }
}
"@
if ($Stop) { foreach ($x in $Stop -split ',') { $p, $at = $x -split ':'; "$x $([RunMark]::Stop([int]$p, [long]$at))" }; exit 0 }
$all = @(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.ParentProcessId -ne $PID -and $_.CreationDate } | ForEach-Object {
  $has = if ($Mark) { [RunMark]::Has([int]$_.ProcessId, "PROVE_HANDS_OFF_RUN=$Mark") } else { 0 }
  @{ pid = $_.ProcessId; parent = $_.ParentProcessId; name = $_.Name; cmd = "$($_.CommandLine)"; at = ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds(); session = $_.SessionId; run = $(if ($has -lt 0) { $null } else { $has -eq 1 }) } })
ConvertTo-Json -Compress -InputObject $all
