param([int]$ProcId,[string]$Shot)
Add-Type @'
using System;using System.Text;using System.Collections.Generic;using System.Runtime.InteropServices;
public class W{public delegate bool P(IntPtr h,IntPtr l);[DllImport("user32.dll")]public static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll")]public static extern IntPtr GetWindow(IntPtr h,uint c);[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);public struct R{public int L,T,Rr,B;}
public static List<string> All(uint pid){var o=new List<string>();EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h)){var s=new StringBuilder(300);GetWindowText(h,s,300);R r;GetWindowRect(h,out r);o.Add(h+" owner="+GetWindow(h,4)+" '"+s+"' "+r.L+","+r.T+" "+(r.Rr-r.L)+"x"+(r.B-r.T));}return true;},IntPtr.Zero);return o;}}
'@
$p=Get-Process -Id $ProcId; "MainWindowHandle=$($p.MainWindowHandle) title='$($p.MainWindowTitle)'"; "front to back:"; [W]::All($ProcId)
if($Shot){Add-Type -AssemblyName System.Windows.Forms,System.Drawing;$b=[Windows.Forms.SystemInformation]::VirtualScreen;$i=New-Object Drawing.Bitmap $b.Width,$b.Height;$g=[Drawing.Graphics]::FromImage($i);$g.CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size);$i.Save($Shot);$g.Dispose();$i.Dispose()}
