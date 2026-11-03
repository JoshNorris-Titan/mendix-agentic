# Studio Pro's own Version Control steps for merge.mjs, one per call. Studio Pro must be open on the app.
# Prints one result line; fails (exit 1) with Studio Pro's own message when a step doesn't end the expected way.
#   -Step pull                    Version Control > Pull. "updated" or "up to date"
#   -Step merge -Branch <b>       Merge Changes Here > Merge feature branch > <b>. "merged", or "conflict" (left open)
#   -Step abort                   aborts an open merge (the conflict window's Abort, or the merge bar's Abort Merge), Yes
#   -Step conclude -Message <m>   the merge bar's Commit, then Commit and Push with <m>
#   -Step revert -Revision <sha>  Revert a Commit with that revision; leaves the reverse changes uncommitted
#   -Step commit -Message <m>     Version Control > Commit, Commit and Push
# The steps and window names were mapped on SPB-027 and SPB-045 (spikes/spb-027/dump-*.txt).
param([Parameter(Mandatory)][ValidateSet('pull', 'merge', 'abort', 'conclude', 'revert', 'commit')][string]$Step,
      [string]$App = '', [string]$Branch, [string]$Message, [string]$Revision)
. (Join-Path $PSScriptRoot 'ui.ps1')
$p = Get-AppStudioPro $App
function Fail($msg) { [Console]::Error.WriteLine("FAILED: $msg"); exit 1 }
function Expect([string[]]$names, [int]$seconds) {
  $d = Wait-Dialog $p { $_.Current.Name -in $names -or $_.Current.Name -eq 'Error' } $seconds
  if (-not $d) { Fail "none of '$($names -join "', '")' within $seconds s" }
  # an Error box: close it (it has OK or Close) and fail with Studio Pro's own words
  if ($d.Current.Name -eq 'Error') { $m = Get-Message $d; try { Close-Message $d } catch {}; Fail "Studio Pro: $m" }
  $d
}
function Close-Message($d) { $b = (Find-In $d 'OK' $CT::Button); if (-not $b) { $b = Find-In $d 'Close' $CT::Button }; Press $b }
function Bar-Button([string]$name) {
  $main = $AE::FromHandle($p.MainWindowHandle)
  $main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | Where-Object { $_.Current.Name -eq $name -and $_.Current.AutomationId -eq 'button' } | Select-Object -First 1
}
function Commit-Window([string]$msg) {
  $d = Expect @('Commit') 90
  Set-Text (Find-In $d 'Message' $CT::Edit) $msg
  Press (Find-In $d 'CommitandPush' $CT::Button)
  $until = (Get-Date).AddMinutes(3)
  do {
    Start-Sleep -Seconds 2
    $err = Get-Dialogs $p | Where-Object { $_.Current.Name -eq 'Error' } | Select-Object -First 1
    if ($err) { Fail "Studio Pro: $(Get-Message $err)" }
  } until (-not (Get-Dialogs $p | Where-Object { $_.Current.Name -eq 'Commit' }) -or (Get-Date) -gt $until)
  if (Get-Dialogs $p | Where-Object { $_.Current.Name -eq 'Commit' }) { Fail 'the Commit window was still open after 3 minutes' }
}

switch ($Step) {
  'pull' {
    Invoke-Menu $p 'Version Control' 'Pull*'
    $d = Expect @('Information') 180
    $m = Get-Message $d; Close-Message $d
    if ($m -like '*already up to date*') { 'up to date' } elseif ($m -like '*was updated*') { 'updated' } else { Fail "unexpected: $m" }
  }
  'merge' {
    if (-not $Branch) { Fail '-Branch is required' }
    Invoke-Menu $p 'Version Control' 'Merge Changes Here*'
    # Merge first checks the working copy; uncommitted changes (untracked files included) end in an Error (SPB-027)
    $d = Expect @('Merge') 60
    $r = Find-In $d 'Merge feature branch' $CT::RadioButton
    $r.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Press (Find-In $d 'Next' $CT::Button)
    Start-Sleep -Seconds 1
    $cb = $d.FindFirst($Desc, (Cond $AE::AutomationIdProperty 'Branchline'))
    $cb.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Expand(); Start-Sleep -Seconds 1
    $items = @($cb.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::ListItem)))
    $hit = $items | Where-Object { $_.Current.Name -eq $Branch -or $_.FindAll($Desc, (Cond $AE::NameProperty $Branch)).Count -gt 0 } | Select-Object -First 1
    if (-not $hit) { $cb.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Collapse(); Press (Find-In $d 'Cancel' $CT::Button); Fail "no branch line '$Branch' (have: $(($items | ForEach-Object { $_.Current.Name }) -join ', '))" }
    $hit.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    $cb.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Collapse()
    Press (Find-In $d 'Merge' $CT::Button)
    $d = Expect @('Information', 'Detected conflicts while merging') 300
    if ($d.Current.Name -eq 'Information') { Close-Message $d; 'merged' } else { 'conflict' }
  }
  'abort' {
    $c = Get-Dialogs $p | Where-Object { $_.Current.Name -eq 'Detected conflicts while merging' } | Select-Object -First 1
    if ($c) { Press (Find-In $c 'Abort' $CT::Button) } else { $b = Bar-Button 'Abort Merge'; if (-not $b) { Fail 'no merge to abort' }; Press $b }
    $w = Expect @('Warning') 30
    Press (Find-In $w 'Yes' $CT::Button)
    Start-Sleep -Seconds 5
    'aborted'
  }
  'conclude' {
    $b = Bar-Button 'Commit'
    if (-not $b) { Fail "no merge bar Commit button (is a merge open?)" }
    Press $b
    Commit-Window $Message
    'concluded'
  }
  'revert' {
    Invoke-Menu $p 'Version Control' 'Revert a Commit*'
    $d = Expect @('Revert Committed Changes') 60
    # the Revision box is read-only: pick the commit with Select…, whose grid lists commits by short hash (SPB-045)
    Press (Find-In $d 'Select' $CT::Button)
    $short = $Revision.Substring(0, 7)
    $until = (Get-Date).AddSeconds(30)
    do { Start-Sleep -Seconds 1; $grid = $d.FindFirst($Desc, (Cond $AE::AutomationIdProperty 'RevisionsGridControl')) } until ($grid -or (Get-Date) -gt $until)
    if (-not $grid) { Press (Find-In $d 'Cancel' $CT::Button); Fail 'the revision picker did not open' }
    $row = $grid.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::DataItem)) | Where-Object { $_.FindAll($Desc, (Cond $AE::NameProperty $short)).Count -gt 0 } | Select-Object -First 1
    if (-not $row) { Fail "commit $short isn't in the picker's list (it shows the latest commits on this branch line)" }
    $row.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    # the picker sits inside the same window; its OK comes before the window's own OK
    Press @($d.FindAll($Desc, (Cond $AE::AutomationIdProperty 'OK')) | Where-Object { $_.Current.ControlType -eq $CT::Button })[0]
    Start-Sleep -Seconds 2
    $got = $d.FindFirst($Desc, (Cond $AE::AutomationIdProperty 'Revision')).GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
    if ($got -ne $Revision) { Press (Find-In $d 'Cancel' $CT::Button); Fail "the Revision box says '$got', not $Revision" }
    Press (Find-In $d 'OK' $CT::Button)
    # it merges the reverse into the working copy; a message or nothing may follow
    Start-Sleep -Seconds 10
    $m = Get-Dialogs $p | Select-Object -First 1
    if ($m -and $m.Current.Name -eq 'Error') { Fail "Studio Pro: $(Get-Message $m)" }
    if ($m) { "after revert: $($m.Current.Name): $(Get-Message $m)"; Close-Message $m } else { 'reverted (uncommitted)' }
  }
  'commit' {
    Invoke-Menu $p 'Version Control' 'Commit*'
    Commit-Window $Message
    'committed'
  }
}
