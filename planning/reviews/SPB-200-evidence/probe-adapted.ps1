# SPB-200 review probe: reuses the test harness's stand-in window and stubs, then runs extra cases on the REAL
# sp-commit.ps1 lines (39-42) and sp-merge.ps1 Commit-Window / Select-Radio. No Studio Pro, no UI Automation.
param([Parameter(Mandatory)][string]$Scripts, [Parameter(Mandatory)][string]$Harness)
$ErrorActionPreference = 'Stop'
$h = Get-Content -Raw $Harness
$cut = $h.IndexOf('$out = @()')
$pre = $h.Substring(0, $cut) -replace '(?m)^param\(.*$', ''
. ([scriptblock]::Create($pre))
foreach ($f in (Fns 'sp-merge.ps1') | Where-Object Name -in 'Select-Radio', 'Commit-Locally') { . ([scriptblock]::Create($f.Extent.Text)) }
$out = @()
# (adapted for the fixed harness: its Window-* and Case functions taken by the parser, not by line filter)
$hast = [System.Management.Automation.Language.Parser]::ParseInput($h, [ref]$null, [ref]$null)
foreach ($fd in $hast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $args[0].Name -match '^(Window-|Case$)' }, $true)) { . ([scriptblock]::Create($fd.Extent.Text)) }
foreach ($fd in (Fns 'sp-commit.ps1') | Where-Object Name -eq 'Get-CommitButton') { . ([scriptblock]::Create($fd.Extent.Text)) }
# sp-commit.ps1's own lines: message, button, cancel-or-press
$spc = Get-Content (Join-Path $Scripts 'sp-commit.ps1')
$i = [array]::IndexOf($spc, '$script:CommitButton = $null')
$body = ($spc[$i..($i + 2)]) -join "`n"
"sp-commit lines run:`n$body`n---"
$spcRun = [scriptblock]::Create('$dlg = $script:dlg; $Message = ''SPB-200: a whole message''; ' + $body)
Case 'spc-ids' (Window-WithIds) $spcRun
Case 'spc-no-ids' (Window-NoIds) $spcRun
Case 'spc-two-text-boxes' (Window-NoIds 2) $spcRun
Case 'spc-no-main-button' (Window-WithIds -noMain) $spcRun
Case 'spc-stuck' (Window-WithIds) $spcRun -readBackFails -stuck
# a lookup that times out AFTER the message is set (Studio Pro stops answering): Find-In for the button throws
$script:findThrowsFor = $null
${function:Find-In-Real} = ${function:Find-In}
function Find-In($dlg, [string]$name, $type = $null) { if ($name -eq $script:findThrowsFor) { throw [TimeoutException]"Studio Pro didn't answer UI Automation" }; Find-In-Real $dlg $name $type }
$script:findThrowsFor = 'CommitandPush'
Case 'spc-button-lookup-times-out' (Window-WithIds) $spcRun
Case 'merge-button-lookup-times-out' (Window-WithIds) { Commit-Window 'SPB-200: a whole message' }
$script:findThrowsFor = $null
# server ahead, -Combine Rebase, but the window has no Rebase option / Select-Radio can't select
function Window-Combine([switch]$radio) {
  $script:edit = El '' 'Edit' 'Message'
  $kids = @((El '' 'Group' 'Message' @($script:edit)), (El 'Commit and combine' 'Button' ''), (El 'Cancel' 'Button' 'Cancel'))
  if ($radio) { $kids += (El 'Rebase' 'Radio' 'Rebase') }
  El 'Commit' 'Window' '' $kids
}
Case 'combine-no-radio' (Window-Combine) { Commit-Window 'SPB-200: a whole message' 'Rebase' }
Case 'combine-radio-select-throws' (Window-Combine -radio) { Commit-Window 'SPB-200: a whole message' 'Rebase' }
Case 'combine-without-flag' (Window-Combine) { Commit-Window 'SPB-200: a whole message' }
$out | ForEach-Object { "{0,-32} open={1,-5} pressed=[{2}] msg='{3}'`n    failed: {4}" -f $_.name, $_.open, ($_.pressed -join ','), $_.message, $_.failed }
