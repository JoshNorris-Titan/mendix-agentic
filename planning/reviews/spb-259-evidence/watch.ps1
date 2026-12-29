# every 1.5 s: Studio Pro's visible windows (Win32, never blocks), hung or not, its CPU and the box's; while $Flag exists, also UIA's windows and a screenshot
param($Id,$Stop,$Flag,$Shots)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-ad270313f7b89f1ec\plugins\mendix-agentic\skills\autonomous\scripts\uia.ps1'
$UiaHungWaitSec = 0
Add-Type -AssemblyName System.Drawing,System.Windows.Forms
Add-Type -TypeDefinition @'
using System;using System.Text;using System.Collections.Generic;using System.Runtime.InteropServices;
public class WW{ delegate bool P(IntPtr h,IntPtr l);[DllImport("user32.dll")]static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll")]static extern bool IsWindowEnabled(IntPtr h);[DllImport("user32.dll")]static extern bool IsHungAppWindow(IntPtr h);[DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int InternalGetWindowText(IntPtr h,StringBuilder s,int n);
public static string L(uint pid){var r=new List<string>();EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h)){var s=new StringBuilder(200);InternalGetWindowText(h,s,200);r.Add("'"+s+"'"+(IsHungAppWindow(h)?" HUNG":"")+(IsWindowEnabled(h)?"":" disabled"));}return true;},IntPtr.Zero);return string.Join("; ",r);}}
'@
$p=Get-Process -Id $Id;$last=$p.TotalProcessorTime;$t=Get-Date;$n=0
while(-not(Test-Path $Stop) -and -not $p.HasExited){
 Start-Sleep -Milliseconds 1500;$p.Refresh();$now=Get-Date;$cpu=($p.TotalProcessorTime-$last).TotalSeconds/($now-$t).TotalSeconds;$last=$p.TotalProcessorTime;$t=$now
 $box=(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime
 $l="$($now.ToUniversalTime().ToString('HH:mm:ss.f')) cores=$([math]::Round($cpu,2)) box=$box% $([WW]::L($Id))"
 if(Test-Path $Flag){ try{ $d=@(foreach($w in @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" -tries 1)){ "[$(Read-Uia $w Name)]"; Find-Uia $w $Kids (Cond $AE::ControlTypeProperty $CT::Window) 'its dialogs' -tries 1 | %{ "inner [$(Read-Uia $_ Name)]" } }) -join ' | ' }catch{ $d="uia: $($_.Exception.Message)" }
  if($n -lt 12){$n++;$b=New-Object Drawing.Bitmap ([Windows.Forms.SystemInformation]::VirtualScreen.Width),([Windows.Forms.SystemInformation]::VirtualScreen.Height);$g=[Drawing.Graphics]::FromImage($b);try{$g.CopyFromScreen(0,0,0,0,$b.Size);$b.Save("$Shots\$($now.ToString('HHmmss')).png")}catch{$l+=" shot failed"};$g.Dispose();$b.Dispose()}
  $l+=" HELD dialogs=[$d]" }
 $l
}
