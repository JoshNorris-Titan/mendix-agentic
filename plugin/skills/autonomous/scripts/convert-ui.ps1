# Studio Pro's own right-click "Convert to nanoflow" / "Convert to microflow" in the App Explorer, for convert.mjs
# (from SPB-068's convert.ps1). convert.mjs reads the model back afterwards; this checks Gate 4 itself too, so running
# it directly can't skip the approval. Prints what it did; fails on an error box or a missing or disabled menu item.
# Usage: powershell -File convert-ui.ps1 [-App <app>] -Module MyFirstModule -Name MF_X -To nanoflow -Modules A,B,...
#   -Modules: every module name in the app, so the row is taken only from under -Module, never a same-named flow
#   in another module (the App Explorer is a flat grid of rows)
param([string]$App, [Parameter(Mandatory)][string]$Module, [Parameter(Mandatory)][string]$Name,
      [Parameter(Mandatory)][ValidateSet('microflow', 'nanoflow')][string]$To, [Parameter(Mandatory)][string]$Modules)
. (Join-Path $PSScriptRoot 'ui.ps1')
Add-Type -AssemblyName System.Windows.Forms
$gate = & node (Join-Path $PSScriptRoot 'gate.mjs') 4
if ($LASTEXITCODE -ne 0) { throw "Gate 4: $gate" }
$p = Get-AppStudioPro $App
$main = $AE::FromHandle($p.MainWindowHandle)
$allModules = $Modules -split ','
$rows = { @($main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::DataItem))) }
# the rows between $Module's row and the next module's row
function Find-Doc {
  $all = & $rows
  $start = -1; for ($i = 0; $i -lt $all.Count; $i++) { if ($all[$i].Current.Name -eq $Module) { $start = $i; break } }
  if ($start -lt 0) { return @() }
  $hits = @()
  for ($i = $start + 1; $i -lt $all.Count; $i++) {
    $n = $all[$i].Current.Name
    if ($allModules -contains $n) { break }
    if ($n -eq $Name) { $hits += $all[$i] }
  }
  , $hits
}
$mod = & $rows | Where-Object { $_.Current.Name -eq $Module } | Select-Object -First 1
if (-not $mod) { throw "Module row '$Module' not found; is the App Explorer showing? (Marketplace modules sit in a collapsed group)" }
# an expanded row may not offer the expand pattern any more (SPB-068 had the same guard); then it's open already
$ec = $null; try { $ec = $mod.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern) } catch {}
if ($ec -and $ec.Current.ExpandCollapseState -ne 'Expanded') { $ec.Expand(); Start-Sleep -Seconds 2 }
$doc = Find-Doc
if ($doc.Count -ne 1) { throw "Expected one row named '$Name' under '$Module', found $($doc.Count)" }
$doc = $doc[0]
$before = @(Get-Dialogs $p | ForEach-Object { $_.Current.NativeWindowHandle })
Click-At $p $doc
Start-Sleep -Milliseconds 500
Click-At $p $doc -Right
$until = (Get-Date).AddSeconds(5)
do {
  Start-Sleep -Milliseconds 500
  $items = @($AE::RootElement.FindAll($Kids, (Cond $AE::ProcessIdProperty $p.Id)) | ForEach-Object { $_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)) }) +
           @($main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Menu)) | ForEach-Object { $_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)) })
  $want = $items | Where-Object { $_.Current.Name -like "Convert to $To*" } | Select-Object -First 1
} until ($want -or (Get-Date) -gt $until)
if (-not $want) { [Windows.Forms.SendKeys]::SendWait('{ESC}'); throw "No 'Convert to $To' in the context menu" }
if (-not $want.Current.IsEnabled) { [Windows.Forms.SendKeys]::SendWait('{ESC}'); throw "'$($want.Current.Name)' is disabled" }
Press $want
"invoked '$($want.Current.Name)' on $Module.$Name"
# 11.12.6 asks nothing (SPB-068). Only windows that appeared since the click are looked at: one about converting with a
# Yes/Convert button is answered; anything else is reported, and the script fails without pressing Yes.
Start-Sleep -Seconds 3
foreach ($d in Get-Dialogs $p) {
  if ($before -contains $d.Current.NativeWindowHandle -or $d.Current.Name -eq 'Progress') { continue }
  $msg = Get-Message $d
  $yes = Find-In $d 'Yes' $CT::Button; if (-not $yes) { $yes = Find-In $d 'Convert' $CT::Button }
  if ($yes -and "$($d.Current.Name) $msg" -match 'onvert') { Press $yes; "answered '$($d.Current.Name)': $msg"; continue }
  throw "Studio Pro showed '$($d.Current.Name)': $msg (not answered)"
}
'done'
