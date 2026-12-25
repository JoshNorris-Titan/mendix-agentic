# Studio Pro's main window (SPB-302). Dot-source it: it defines a type and two members, and drives nothing by itself. uia.ps1
# loads it; so does a script that closes Studio Pro without the rest (revive.mjs, locked-launch.mjs, planning/tools/close-app.ps1).
# .NET's main window is the first visible one without an owner, front to back, and a mouse hint (nameless, 43x26, no owner;
# seen on 11.18.0) is one: the real window was then taken for an open dialog and a save was refused, and a request to close
# went to the hint. So for a process named studiopro, once this is loaded, MainWindowHandle is .NET's answer when that window
# has a title and no owner, else the first visible window of the process that has; without one, .NET's answer. And
# CloseMainWindow() asks that window. As .NET does, it returns false for no window and for one held by a dialog (disabled).
if (-not ('UiaMainWindow' -as [type])) { Add-Type @'
using System; using System.Runtime.InteropServices;
public static class UiaMainWindow {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  static bool Is(IntPtr h, uint pid) { uint p; GetWindowThreadProcessId(h, out p); return p == pid && IsWindowVisible(h) && GetWindow(h, 4) == IntPtr.Zero && GetWindowTextLength(h) > 0; }
  public static IntPtr Of(int pid, IntPtr net) {
    if (net != IntPtr.Zero && Is(net, (uint)pid)) return net;
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { if (!Is(h, (uint)pid)) return true; found = h; return false; }, IntPtr.Zero);
    return found != IntPtr.Zero ? found : net;
  }
  public static bool Close(IntPtr h) { return h != IntPtr.Zero && IsWindowEnabled(h) && PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); }
}
'@ }
Update-TypeData -TypeName System.Diagnostics.Process -MemberType ScriptProperty -MemberName MainWindowHandle -Force -Value {
  $net = $this.PSBase.MainWindowHandle; if ($this.PSBase.ProcessName -eq 'studiopro') { [UiaMainWindow]::Of($this.PSBase.Id, $net) } else { $net }
}
Update-TypeData -TypeName System.Diagnostics.Process -MemberType ScriptMethod -MemberName CloseMainWindow -Force -Value {
  if ($this.PSBase.ProcessName -eq 'studiopro') { [UiaMainWindow]::Close([UiaMainWindow]::Of($this.PSBase.Id, $this.PSBase.MainWindowHandle)) } else { $this.PSBase.CloseMainWindow() }
}
