# Can Studio Pro's desktop be driven? Dot-source it (ui.ps1 and run-app-ui.ps1 do); it defines functions only.
# A Windows session has two ways of not being there, and they stop different things:
#   disconnected  Remote Desktop was closed or dropped (or the user was switched away): nothing is drawn. A menu
#                 opened through UI Automation stays closed with no error, so its items look missing (11.12.2, seen
#                 on studio-box-1 2026-12-17), and no key or click arrives. A disconnected session is locked as well.
#   locked        still connected, at the lock screen: opening a menu and pressing its items through UI Automation
#                 worked (11.12.6, 2026-10-28), but keys, clicks and paste don't reach Studio Pro.
# So menus need a connected session, and keys and clicks an unlocked one too. Never tell the two apart by LogonUI.exe
# or OpenInputDesktop: both look the same when the session is only locked.
# The session asked about is Studio Pro's own, not the script's.
. (Join-Path $PSScriptRoot 'windows-prompt-core.ps1')   # a Windows question that keeps the front (SPB-273)
if (-not ('BoxSession' -as [type])) { Add-Type @'
using System; using System.Runtime.InteropServices;
public static class BoxSession {
  [DllImport("wtsapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool WTSQuerySessionInformationW(IntPtr server, int session, int infoClass, out IntPtr buffer, out int bytes);
  [DllImport("wtsapi32.dll")] static extern void WTSFreeMemory(IntPtr p);
  // { connect state, session flags } from WTSSessionInfoEx (25), or null when Windows doesn't say. WTSINFOEXW is a
  // level (1), then at offset 8 the session id, the connect state (4 = disconnected) and the flags (0 = locked, 1 = unlocked)
  public static int[] Read(int session) {
    IntPtr b; int n;
    if (!WTSQuerySessionInformationW(IntPtr.Zero, session, 25, out b, out n)) return null;
    try {
      if (n < 20 || Marshal.ReadInt32(b, 0) != 1) return null;
      return new int[] { Marshal.ReadInt32(b, 12), Marshal.ReadInt32(b, 16) };
    } finally { WTSFreeMemory(b); }
  }
}
'@ }
# 'ok', 'locked', 'disconnected', or 'unknown' when Windows doesn't say (callers carry on then, as before this check)
function Get-DesktopState([int]$session) {
  $s = try { [BoxSession]::Read($session) } catch { $null }
  if (-not $s) { return 'unknown' }
  if ($s[0] -eq 4) { return 'disconnected' }
  if ($s[1] -eq 0) { return 'locked' }
  if ($s[1] -eq 1) { return 'ok' }
  'unknown'
}
# Before opening a menu. The first word of the error is what callers match (Test-NoDesktop, vc.mjs).
function Assert-DesktopConnected($p) {
  if ((Get-DesktopState $p.SessionId) -eq 'disconnected') {
    throw "DISCONNECTED: the Windows session Studio Pro runs in has no desktop (its Remote Desktop connection was closed or dropped), so Studio Pro's menus can't open. Connect to $env:COMPUTERNAME as the user who runs Studio Pro, keep that connection open, then run this again"
  }
}
# Before any key or click, which a locked session doesn't pass on either
function Assert-DesktopUsable($p) {
  Assert-DesktopConnected $p
  if ((Get-DesktopState $p.SessionId) -eq 'locked') {
    throw "LOCKED: the Windows session Studio Pro runs in is at the lock screen, so keys and clicks can't reach it. Unlock $env:COMPUTERNAME, then run this again"
  }
}
# also a Windows question on the screen (windows-prompt-core.ps1): like the other two, trying again changes nothing
function Test-NoDesktop($err) { "$(if ($err -is [Management.Automation.ErrorRecord]) { $err.Exception.Message } else { $err })" -match '^(DISCONNECTED|LOCKED|BLOCKED-BY-PROMPT): ' }
