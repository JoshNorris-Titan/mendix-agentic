# Opens one test app the way a person would, with no check of the port: Studio Pro started on the .mpr. Then waits for its lock.
param([string]$Version, [string]$Mpr)
$ErrorActionPreference = 'Stop'
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\spb-304-wrong-app\plugins\mendix-agentic\skills\open-studio-pro\scripts\launch-core.ps1'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$before = @(Get-Process studiopro -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
Start-StudioProProcess "C:\Program Files\Mendix\$Version\modeler\studiopro.exe" "`"$Mpr`""
for ($i = 0; $i -lt 90; $i++) {
  Start-Sleep -Seconds 2
  $o = Get-LockHolder $Mpr; if ($o) { "lock: pid $($o.Id) after $(2 * ($i + 1)) s"; exit 0 }
  # the start window's "Sign In Later", as open-app.ps1 does; nothing is ever entered
  foreach ($p in Get-Process studiopro -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id -and $_.Path -like "*\$Version\*" }) {
    try {
      $h = $p.MainWindowHandle; if ($h -eq [IntPtr]::Zero) { continue }
      $e = [Windows.Automation.AutomationElement]::FromHandle($h); if ($e.Current.Name -ne 'Mendix Studio Pro - Sign In') { continue }
      $b = $e.FindFirst([Windows.Automation.TreeScope]::Descendants, (New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty, 'Sign In Later')))
      if ($b) { $b.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); 'clicked Sign In Later' }
    } catch {}
  }
}
throw 'no lock in 180 s'
