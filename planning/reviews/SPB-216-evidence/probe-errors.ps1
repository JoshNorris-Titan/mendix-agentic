# SPB-216: read-only UI Automation look at one Studio Pro: its top-level windows, then every element in its main window
# whose name looks like an error code or an error count. Presses nothing.
param([Parameter(Mandatory)][int]$ProcessId, [string]$Shot)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
$A = [System.Windows.Automation.AutomationElement]
$root = $A::RootElement
$pc = New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty, $ProcessId)
$tops = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $pc)
"top-level windows of pid ${ProcessId}: $($tops.Count)"
foreach ($t in $tops) { "  [$($t.Current.ControlType.ProgrammaticName)] '$($t.Current.Name)' class=$($t.Current.ClassName)" }
foreach ($t in $tops) {
  $all = $t.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  "window '$($t.Current.Name)': $($all.Count) elements"
  $seen = @{}
  foreach ($e in $all) {
    $n = try { $e.Current.Name } catch { '' }
    if (-not $n) { continue }
    if ($n -match 'CE\d{4}|\b\d+ (Error|Errors|Warning|Warnings|Deprecation|Deprecations)\b|JDK|Java|dependenc|contains errors|Checking for errors' -and -not $seen[$n]) {
      $seen[$n] = 1; "  [$($e.Current.ControlType.ProgrammaticName)] $($n -replace '\s+', ' ')"
    }
  }
}
if ($Shot) {
  $p = Get-Process -Id $ProcessId
  Add-Type @'
using System; using System.Runtime.InteropServices;
public static class W { [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r); }
'@
  $r = New-Object W+R; [void][W]::GetWindowRect($p.MainWindowHandle, [ref]$r)
  $w = $r.Ri - $r.L; $h = $r.B - $r.T
  if ($w -gt 0 -and $h -gt 0) {
    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size)
    $bmp.Save($Shot, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose(); "screenshot: $Shot ($w x $h)"
  } else { "screenshot: window has no size (minimised?)" }
}
