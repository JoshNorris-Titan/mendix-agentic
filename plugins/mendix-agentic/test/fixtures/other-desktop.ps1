# Test helper (close-save.test.mjs): starts the stand-in on a desktop of its own, where its windows can't be listed from here, as those of a
# program in another Windows session can't. Prints its process id, and waits for it.
param([string]$Script, [string]$Mode, [string]$Dir)
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Dk {
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct SI { public int cb; public string r, d, t; public int x,y,xs,ys,xc,yc,fa,fl; public short sw, cb2; public IntPtr r2,i,o,e; }
 [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr p,t; public int pid,tid; }
 [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateDesktop(string n, IntPtr a, IntPtr b, int f, uint acc, IntPtr s);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcess(string a, System.Text.StringBuilder c, IntPtr x, IntPtr y, bool i, uint f, IntPtr e, string d, ref SI s, out PI p);
 public static int Go(string name, string cmd){ var h=CreateDesktop(name,IntPtr.Zero,IntPtr.Zero,0,0x10000000,IntPtr.Zero); if(h==IntPtr.Zero) throw new Exception("desk "+Marshal.GetLastWin32Error());
  var s=new SI(); s.cb=Marshal.SizeOf(typeof(SI)); s.d=name; PI p; if(!CreateProcess(null,new System.Text.StringBuilder(cmd),IntPtr.Zero,IntPtr.Zero,false,0x08000000,IntPtr.Zero,null,ref s,out p)) throw new Exception("proc "+Marshal.GetLastWin32Error()); return p.pid; }
}
'@
$id=[Dk]::Go("close-save-test-$PID","powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -File `"$Script`" -Mode $Mode -Dir `"$Dir`"")
"PID $id"
Wait-Process -Id $id -ErrorAction SilentlyContinue
