# SPB-303 live try: an edit made as a person makes one, in the test app's Studio Pro only: Go to a document, an activity
# added on its canvas with the keyboard. Then says what the File menu can save.   -Mpr <test app> -Name <document>
param([string]$Mpr, [string]$Name)
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+\\Throwaway\.mpr$') { throw "not a test app" }
. (Join-Path $PSScriptRoot '..\..\..\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1')
try {
  $p = Get-MprStudioPro $Mpr; $main = $AE::FromHandle($p.MainWindowHandle)
  $d = @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name }); if ($d) { throw "a window is open: $($d -join ', ')" }
  function Keys($k, $s) { Assert-Front $p; [Windows.Forms.SendKeys]::SendWait($k); Start-Sleep $s }
  Keys '^g' 2; [Windows.Forms.SendKeys]::SendWait($Name); Start-Sleep 3; [Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 5
  function Saves {
    $m = Find-TopMenu $main 'File'; $ec = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern); $ec.Expand(); Start-Sleep -Milliseconds 700
    @(Find-Uia $m $Desc $Any 'file items' { (Read-Uia $_ Name) -match '^_?Save' -and (Read-Uia $_ ControlType) -eq $CT::MenuItem } | ForEach-Object { "$(Read-Uia $_ Name)=$(Read-Uia $_ IsEnabled)" }) -join ', '
    Close-Menu $ec }
  # a click on the returned value's text gives the canvas the keyboard; the arrow keys then open the box of activities to add on the line
  $t = Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::TabItem) 'its tab' { "$(Read-Uia $_ Name)".StartsWith("$Name [") } -First
  $e = Find-Uia $t $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'the returned value' { "$(Read-Uia $_ Name)".StartsWith('$Number *') } -First
  if (-not $e) { throw 'its canvas has no returned value to click' }
  Click-At $p $e; Start-Sleep 1; [Windows.Forms.SendKeys]::SendWait('{RIGHT}{RIGHT}{RIGHT}'); Start-Sleep 2
  [Windows.Forms.SendKeys]::SendWait('variable'); Start-Sleep 2; [Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 3
  $d = @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name }); if ($d) { throw "a window opened: $($d -join ', ')" }
  "an activity added on its canvas; File: $(Saves)"
} finally { Exit-UiInputLock }
