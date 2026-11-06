# Studio Pro's own Version Control steps for merge.mjs, one per call. Studio Pro must be open on the app.
# Prints one result line; fails (exit 1) with Studio Pro's own message when a step doesn't end the expected way.
#   -Step pull                    Version Control > Pull. "updated" or "up to date"
#   -Step merge -Branch <b>       Merge Changes Here > Merge feature branch > <b>. "merged", or "conflict" (left open)
#   -Step abort                   aborts an open merge (the conflict window's Abort, or the merge bar's Abort Merge), Yes
#   -Step conclude -Message <m>   the merge bar's Commit, then Commit and Push with <m>
#   -Step revert -Revision <sha>  Revert a Commit with that revision; leaves the reverse changes uncommitted
#   -Step commit -Message <m>     Version Control > Commit, Commit and Push
#   -Step push                    Version Control > Push (n commit(s)), for commits not yet pushed. "pushed" (SPB-240)
# -Mpr <path> finds the Studio Pro by the app file's lock instead of the autonomous block's app (vc.mjs, SPB-240).
# A Sign In box (no saved sign-in for the server) fails the step: only a person can answer it.
# The steps and window names were mapped on SPB-027 and SPB-045 (spikes/spb-027/dump-*.txt).
param([Parameter(Mandatory)][ValidateSet('pull', 'merge', 'abort', 'conclude', 'revert', 'commit', 'push')][string]$Step,
      [string]$App = '', [string]$Mpr = '', [string]$Branch, [string]$Message, [string]$Revision)
. (Join-Path $PSScriptRoot 'ui.ps1')
function Fail($msg) { [Console]::Error.WriteLine("FAILED: $msg"); exit 1 }
# -Mpr is vc.mjs's route, which runs only after the guard-vc hook's check; vc.mjs marks its calls with MENDIX_VC_RUN
if ($Mpr -and $env:MENDIX_VC_RUN -ne '1') { Fail '-Mpr is only for vc.mjs (mendix-agentic:version-control), which runs when Josh asks' }
$p = if ($Mpr) { Get-MprStudioPro $Mpr } else { Get-AppStudioPro $App }
function Expect([string[]]$names, [int]$seconds) {
  $d = Wait-Dialog $p { $_.Current.Name -in $names -or $_.Current.Name -in 'Error', 'Sign In' } $seconds
  if (-not $d) { Fail "none of '$($names -join "', '")' within $seconds s" }
  if ($d.Current.Name -eq 'Sign In') { try { Press (Find-In $d 'Cancel' $CT::Button) } catch {}; Fail "Studio Pro asks to sign in to the version control server; sign in once in Studio Pro with 'Keep me signed in', then ask again" }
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
  # the ids SPB-027 mapped can be missing (SPB-240, 11.12.6): then the window's one message box, and the button by its name
  $e = Find-In $d 'Message' $CT::Edit
  if (-not $e) { $es = @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Edit)) | Where-Object { $_.Current.IsEnabled }); if ($es.Count -ne 1) { Fail "the Commit window has $($es.Count) text boxes, not one message box" }; $e = $es[0] }
  Set-Text $e $msg
  $b = Find-In $d 'CommitandPush' $CT::Button; if (-not $b) { $b = Find-In $d 'Commit and Push' $CT::Button }
  # the server has commits this branch lacks: the window offers only "Commit and combine" (rebase or merge, SPB-240)
  if (-not $b -and (Find-In $d 'Commit and combine' $CT::Button)) { $c = Find-In $d 'Cancel' $CT::Button; if ($c) { Press $c }; Fail 'the server has commits this branch lacks, so Studio Pro would commit and combine them (rebase or merge); pull first' }
  if (-not $b) { Fail 'no Commit and Push button in the Commit window' }
  Press $b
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
    # Pull is disabled for a moment while Studio Pro finishes a commit or push (SPB-240): try for a minute
    $until = (Get-Date).AddSeconds(60)
    while ($true) { try { Invoke-Menu $p 'Version Control' 'Pull*'; break } catch { if ((Get-Date) -gt $until) { Fail "Studio Pro's Pull isn't available: $_" }; Start-Sleep -Seconds 5 } }
    # local commits not yet pushed: Studio Pro asks Rebase or Merge in a window named Pull (SPB-240). That's Josh's
    # choice: cancel and say so. Only that window has a Rebase option; any other window named Pull is waited out.
    # Every open window is looked at on each pass, so a lingering Pull window can't hide the Information box.
    $until = (Get-Date).AddSeconds(180); $d = $null
    do {
      $all = @(Get-Dialogs $p)
      $s = $all | Where-Object { $_.Current.Name -eq 'Sign In' } | Select-Object -First 1
      if ($s) { try { Press (Find-In $s 'Cancel' $CT::Button) } catch {}; Fail "Studio Pro asks to sign in to the version control server; sign in once in Studio Pro with 'Keep me signed in', then ask again" }
      $err = $all | Where-Object { $_.Current.Name -eq 'Error' } | Select-Object -First 1
      if ($err) { $m = Get-Message $err; try { Close-Message $err } catch {}; Fail "Studio Pro: $m" }
      $q = $all | Where-Object { $_.Current.Name -eq 'Pull' -and (Find-In $_ 'Rebase' $CT::RadioButton) } | Select-Object -First 1
      if ($q) { $c = Find-In $q 'Cancel' $CT::Button; if ($c) { Press $c }; Fail 'there are local commits not on the server, so Studio Pro asks whether to rebase or merge them, which is for Josh to pick: he pulls from Studio Pro' }
      $d = $all | Where-Object { $_.Current.Name -eq 'Information' } | Select-Object -First 1
      if ($d) { break }
      Start-Sleep -Milliseconds 500
    } until ((Get-Date) -gt $until)
    if (-not $d) { Fail 'no result from the pull within 180 s' }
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
  'push' {
    # Studio Pro counts the commits to push a little after they're made (SPB-240): try for a minute
    $until = (Get-Date).AddSeconds(60)
    while ($true) { try { Invoke-Menu $p 'Version Control' 'Push (*'; break } catch { if ((Get-Date) -gt $until) { Fail "Studio Pro shows nothing to push: $_" }; Start-Sleep -Seconds 10 } }
    $d = Expect @('Information') 180
    $m = Get-Message $d; Close-Message $d
    if ($m -like '*pushed to the server successfully*') { 'pushed' } else { Fail "unexpected: $m" }
  }
  'commit' {
    Invoke-Menu $p 'Version Control' 'Commit*'
    Commit-Window $Message
    'committed'
  }
}
