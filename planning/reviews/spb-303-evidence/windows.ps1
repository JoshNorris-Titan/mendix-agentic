# SPB-303 live try: the visible top-level windows of one process, each with its title, the window that owns it (0: none) and whether it takes input.
param([int]$Id)
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Wins { delegate bool E(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(E e, IntPtr l); [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c); [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public static string[] Of(int id) { var o = new List<string>(); EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == id && IsWindowVisible(h)) { var s = new StringBuilder(200); GetWindowText(h, s, 200); o.Add("'" + s + "' handle " + h + " owner " + GetWindow(h, 4) + " enabled " + IsWindowEnabled(h)); } return true; }, IntPtr.Zero); return o.ToArray(); } }
'@
[Wins]::Of($Id) -join '; '
