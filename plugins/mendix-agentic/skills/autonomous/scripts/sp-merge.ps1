# Studio Pro's own Version Control steps for merge.mjs, one per call. Studio Pro must be open on the app.
# Prints one result line; fails (exit 1) with Studio Pro's own message when a step doesn't end the expected way.
#   -Step pull                    Version Control > Pull. "updated" or "up to date"
#   -Step merge -Branch <b>       Merge Changes Here > Merge feature branch > <b>. "merged", or "conflict" (left open)
#   -Step abort                   aborts an open merge (the conflict window's Abort, or the merge bar's Abort Merge), Yes
#   -Step conclude -Message <m>   the merge bar's Commit, then Commit and Push with <m>
#   -Step revert -Revision <sha>  Revert a Commit with that revision; leaves the reverse changes uncommitted
#   -Step commit -Message <m>     Version Control > Commit, Commit and Push
#   -Step push                    Version Control > Push (n commit(s)), for commits not yet pushed. "pushed" (SPB-240)
# -Combine Rebase|Merge (with -Mpr; SPB-243) on commit or pull: when the server has moved on, Studio Pro combines its work
#   with this branch's that way and the result is pushed: the Commit window's Commit and combine, or the Pull window's
#   Pull. Rebase ends in "Rebase complete" (Push without testing); Merge in the "Merge complete" bar (its Commit, then
#   Commit and Push, keeping Studio Pro's own merge message). A clash is backed out (Abort, then the discard / Yes) and
#   the step fails with "CLASH: <files>". Without -Combine those windows are cancelled and the step fails, as before.
# -Mpr <path> finds the Studio Pro by the app file's lock instead of the autonomous block's app (vc.mjs, SPB-240).
# A Sign In box (no saved sign-in for the server) fails the step: only a person can answer it.
# The steps and window names were mapped on SPB-027 and SPB-045 (spikes/spb-027/dump-*.txt).
param([Parameter(Mandatory)][ValidateSet('pull', 'merge', 'abort', 'conclude', 'revert', 'commit', 'push')][string]$Step,
      [string]$App = '', [string]$Mpr = '', [string]$Branch, [string]$Message, [string]$Revision,
      [ValidateSet('', 'Rebase', 'Merge')][string]$Combine = '')
. (Join-Path $PSScriptRoot 'ui.ps1')
try {   # the whole script holds the input lock; the finally at the end releases it (SPB-250)
function Fail($msg) { [Console]::Error.WriteLine("FAILED: $msg"); exit 1 }
# -Mpr is vc.mjs's route, which runs only after the guard-vc hook's check; vc.mjs marks its calls with MENDIX_VC_RUN
if ($Mpr -and $env:MENDIX_VC_RUN -ne '1') { Fail '-Mpr is only for vc.mjs (mendix-agentic:version-control), which runs when Josh asks' }
if ($Combine -and -not $Mpr) { Fail '-Combine is only for vc.mjs (-Mpr)' }
$p = if ($Mpr) { Get-MprStudioPro $Mpr } else { Get-AppStudioPro $App }
function Expect([string[]]$names, [int]$seconds) {
  $d = Wait-Dialog $p { $_.Current.Name -in $names -or $_.Current.Name -in 'Error', 'Sign In' } $seconds
  if (-not $d) { Fail "none of '$($names -join "', '")' within $seconds s" }
  if ($d.Current.Name -eq 'Sign In') { try { Press (Find-In $d 'Cancel' $CT::Button) } catch {}; Fail "Studio Pro asks to sign in to the version control server; sign in once in Studio Pro with 'Keep me signed in', then ask again" }
  # an Error box: close it (it has OK or Close) and fail with Studio Pro's own words
  if ($d.Current.Name -eq 'Error') { $m = Get-Message $d; try { Close-Message $d } catch {}; Fail "Studio Pro: $m" }
  $d
}
# OK or Close, by name or (11.12.6, no names) by the text inside the button
function Close-Message($d) { $b = Find-Button $d 'OK'; if (-not $b) { $b = Find-Button $d 'Close' }; Press $b }
function Bar-Button([string]$name) {
  $main = $AE::FromHandle($p.MainWindowHandle)
  $main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | Where-Object { $_.Current.Name -eq $name -and $_.Current.AutomationId -eq 'button' } | Select-Object -First 1
}
function Commit-Window([string]$msg, [string]$combine = '') {
  $d = Expect @('Commit') 90
  # the ids SPB-027 mapped can be missing (SPB-240, 11.12.6): then the window's one message box, and the button by its name
  $e = Find-In $d 'Message' $CT::Edit
  if (-not $e) { $es = @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Edit)) | Where-Object { $_.Current.IsEnabled }); if ($es.Count -ne 1) { Fail "the Commit window has $($es.Count) text boxes, not one message box" }; $e = $es[0] }
  # an empty message keeps the one Studio Pro filled in (a merge's own "Merge commit")
  if ($msg) { Set-Text $e $msg }
  $b = Find-In $d 'CommitandPush' $CT::Button; if (-not $b) { $b = Find-In $d 'Commit and Push' $CT::Button }
  # the server has commits this branch lacks: the window offers only "Commit and combine" (rebase or merge, SPB-240)
  $cc = if (-not $b) { Find-In $d 'Commit and combine' $CT::Button }
  if ($cc -and -not $combine) { $c = Find-In $d 'Cancel' $CT::Button; if ($c) { Press $c }; Fail 'the server has commits this branch lacks, so Studio Pro would commit and combine them (rebase or merge); pull first' }
  if ($cc) {
    Select-Radio $d $combine
    Press $cc
    # the Commit window closes and the combine's own windows follow
    $until = (Get-Date).AddSeconds(90)
    while ((Get-Dialogs $p | Where-Object { $_.Current.Name -eq 'Commit' }) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 500 }
    return (Finish-Combine $combine)
  }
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

function Select-Radio($d, [string]$name) {
  $r = Find-In $d $name $CT::RadioButton
  if (-not $r) { $c = Find-In $d 'Cancel' $CT::Button; if ($c) { Press $c }; Fail "no $name option in the $($d.Current.Name) window" }
  $r.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
  Start-Sleep -Milliseconds 500
  if (-not $r.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected) { Fail "couldn't pick $name" }
}
# a button by its own name or, when 11.12.6 gives it none, by the text inside it ("_Yes" for Yes)
function Find-Button($d, [string]$name) {
  $b = Find-In $d $name $CT::Button
  if ($b) { return $b }
  @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | Where-Object { $_.Current.IsEnabled -and @($_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Text)) | Where-Object { ($_.Current.Name -replace '_', '') -eq $name }).Count }) | Select-Object -First 1
}
# the merge bar across the top of Studio Pro: its message, and the buttons in it (no ids on 11.12.6), found by its Abort Merge
function Merge-Bar {
  $main = $AE::FromHandle($p.MainWindowHandle)
  $abort = $main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | Where-Object { $_.Current.Name -eq 'Abort Merge' } | Select-Object -First 1
  if (-not $abort) { return $null }
  # the buttons sit in a panel of their own; the bar's message is two levels up from them (11.12.6)
  $buttons = [Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($abort)
  $bar = [Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($buttons)
  $text = @($bar.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Text)) | ForEach-Object { $_.Current.Name } | Where-Object { $_ -like 'Merge*' -and $_ -ne 'Abort Merge' }) | Select-Object -First 1
  [pscustomobject]@{ Text = "$text"; Abort = $abort; Commit = ($buttons.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | Where-Object { $_.Current.Name -eq 'Commit' } | Select-Object -First 1) }
}
$checkout = if ($Mpr) { Split-Path -Parent $Mpr }
# git in the checkout, read-only. ui.ps1 sets ErrorActionPreference Stop, under which Windows PowerShell 5.1 turns any
# stderr line from a native command (a warning, "no upstream") into a terminating error: here it's just no answer
function G { $ErrorActionPreference = 'Continue'; try { & git -C $checkout @args 2>$null } catch { $null } }
function Clashing { (@(G diff --name-only --diff-filter=U 2>$null) | Where-Object { $_ }) -join ', ' }
# a combine is still open while git has a rebase or a merge in progress
function Combine-Open {
  $rb = G rev-parse --path-format=absolute --git-path rebase-merge 2>$null
  $ra = G rev-parse --path-format=absolute --git-path rebase-apply 2>$null
  $mh = G rev-parse -q --verify MERGE_HEAD 2>$null
  [bool](($rb -and (Test-Path -LiteralPath $rb)) -or ($ra -and (Test-Path -LiteralPath $ra)) -or $mh)
}
# this branch is what the server has (asked of the server itself, not a remote-tracking ref)
function Level {
  $h = G rev-parse HEAD 2>$null
  $b = G rev-parse --abbrev-ref HEAD 2>$null
  $r = (G ls-remote origin "refs/heads/$b" 2>$null) -split '\s' | Select-Object -First 1
  [bool]($h -and $r -and $h -eq $r)
}
function Backed-Out([string]$files, [string]$how) {
  if (-not $files) { $files = 'the same files' }
  $until = (Get-Date).AddSeconds(90)
  while ((Combine-Open) -and (Get-Date) -lt $until) { Start-Sleep -Seconds 1 }
  if (Combine-Open) { Fail "CLASH: you and the server both changed $files, and backing the $how out didn't finish: it is still open in Studio Pro for Josh to settle or abort." }
  Fail "CLASH: you and the server both changed $files, so Studio Pro couldn't combine them by $how. Backed out: the files are as they were before the $how."
}
# after the combine started: follow Studio Pro to a pushed result, or back a clash out. A Crash Report box (Studio Pro's
# own, e.g. a portal look-up failing) is left alone.
function Finish-Combine([string]$how) {
  $until = (Get-Date).AddSeconds(300); $pushed = $false; $errSeen = $null
  do {
    Start-Sleep -Milliseconds 700
    $all = @(Get-Dialogs $p)
    $s = $all | Where-Object { $_.Current.Name -eq 'Sign In' } | Select-Object -First 1
    if ($s) { try { Press (Find-In $s 'Cancel' $CT::Button) } catch {}; Fail "Studio Pro asks to sign in to the version control server; sign in once in Studio Pro with 'Keep me signed in', then ask again" }
    $err = $all | Where-Object { $_.Current.Name -eq 'Error' } | Select-Object -First 1
    if ($err) {
      $m = Get-Message $err; try { Close-Message $err } catch {}
      # a clash Studio Pro can't parse (both sides added the same file) comes as an Error first, then the usual clash
      # bar or window: with the combine open, keep going so it's backed out like any clash (SPB-243 review re-proof)
      if (-not (Combine-Open)) { Fail "Studio Pro: $m" }
      $soon = (Get-Date).AddSeconds(60); if ($soon -lt $until) { $until = $soon }
      $errSeen = $m
      continue
    }
    if ($how -eq 'Rebase') {
      $c = $all | Where-Object { $_.Current.Name -eq 'Detected conflicts while rebase' } | Select-Object -First 1
      if ($c) {
        $files = Clashing
        Press (Find-Button $c 'Abort')
        $a = Expect @('Abort rebase') 30
        Press (Find-Button $a 'Discard changes and abort rebase')
        Backed-Out $files 'rebase'
      }
      $done = $all | Where-Object { $_.Current.Name -eq 'Rebase complete' } | Select-Object -First 1
      # pushed, but the window closed without its message: the server's branch is the result
      if ($pushed -and -not $done -and -not (Combine-Open) -and (Level)) { return 'combined by rebase and pushed' }
      if ($done) {
        $m = Get-Message $done
        # pushed: closing the box is tidying only, so a missing OK doesn't turn a push into a failure
        if ($m -like '*pushed to the server successfully*') { try { Press (Find-Button $done 'OK') } catch {}; return 'combined by rebase and pushed' }
        # every local commit was already on the server (the rebase dropped it as empty): nothing to push, and Push
        # without testing would just close the window with no message (SPB-243 re-proof R7/R8)
        if (-not $pushed -and (Level)) { try { Press (Find-Button $done 'Finish') } catch {}; return 'combined by rebase; nothing left to push' }
        if (-not $pushed) {
          $b = Find-Button $done 'Push without testing'
          if (-not $b) { Fail 'the rebase finished but Rebase complete has no Push without testing button; the combined commits are here, not pushed' }
          Press $b; $pushed = $true
        }
      }
    } else {
      # a merge clash can also come as the window the merge step knows (SPB-027): its Abort, then Warning Yes
      $c = $all | Where-Object { $_.Current.Name -eq 'Detected conflicts while merging' } | Select-Object -First 1
      if ($c) {
        $files = Clashing
        Press (Find-Button $c 'Abort')
        $w = Expect @('Warning') 30
        Press (Find-Button $w 'Yes')
        Backed-Out $files 'merge'
      }
      $bar = Merge-Bar
      if ($bar -and $bar.Text -like 'Merge: Conflicts*') {
        $files = Clashing
        Press $bar.Abort
        $w = Expect @('Warning') 30
        Press (Find-Button $w 'Yes')
        Backed-Out $files 'merge'
      }
      if ($bar -and $bar.Text -like 'Merge complete*' -and -not ($all | Where-Object { $_.Current.Name -eq 'Update' })) {
        if (-not $bar.Commit) { Fail 'the merge bar has no Commit button' }
        Press $bar.Commit
        Commit-Window ''
        if (Combine-Open) { Fail 'the merge commit window closed but the merge is still open' }
        return 'combined by merge and pushed'
      }
    }
  } until ((Get-Date) -gt $until)
  $open = if (Combine-Open) { " The $($how.ToLower()) is still open in Studio Pro for Josh to settle or abort." } else { '' }
  $said = if ($errSeen) { " Studio Pro said: $errSeen" } else { '' }
  Fail "the $($how.ToLower()) didn't finish in time; look at Studio Pro.$open$said"
}

switch ($Step) {
  'pull' {
    # Pull is disabled for a moment while Studio Pro finishes a commit or push (SPB-240): try for a minute
    $until = (Get-Date).AddSeconds(60)
    $head0 = if ($checkout) { G rev-parse HEAD 2>$null }
    while ($true) { try { Invoke-Menu $p 'Version Control' 'Pull*'; break } catch { if ((Get-Date) -gt $until) { Fail "Studio Pro's Pull isn't available: $_" }; Start-Sleep -Seconds 5 } }
    # local commits not yet pushed: Studio Pro asks Rebase or Merge in a window named Pull (SPB-240). That's Josh's
    # choice: cancel and say so. Only that window has a Rebase option; any other window named Pull is waited out.
    # Every open window is looked at on each pass, so a lingering Pull window can't hide the Information box.
    $until = (Get-Date).AddSeconds(180); $d = $null; $settled = 0
    do {
      $all = @(Get-Dialogs $p)
      $s = $all | Where-Object { $_.Current.Name -eq 'Sign In' } | Select-Object -First 1
      if ($s) { try { Press (Find-In $s 'Cancel' $CT::Button) } catch {}; Fail "Studio Pro asks to sign in to the version control server; sign in once in Studio Pro with 'Keep me signed in', then ask again" }
      $err = $all | Where-Object { $_.Current.Name -eq 'Error' } | Select-Object -First 1
      if ($err) { $m = Get-Message $err; try { Close-Message $err } catch {}; Fail "Studio Pro: $m" }
      $q = $all | Where-Object { $_.Current.Name -eq 'Pull' -and (Find-In $_ 'Rebase' $CT::RadioButton) } | Select-Object -First 1
      if ($q -and $Combine) { Select-Radio $q $Combine; Press (Find-Button $q 'Pull'); Finish-Combine $Combine; return }
      if ($q) { $c = Find-In $q 'Cancel' $CT::Button; if ($c) { Press $c }; Fail 'there are local commits not on the server, so Studio Pro asks whether to rebase or merge them, which is for Josh to pick: he pulls from Studio Pro' }
      $d = $all | Where-Object { $_.Current.Name -eq 'Information' } | Select-Object -First 1
      if ($d) { break }
      # 11.12.6 sometimes reports a pull only as a notification, with no Information box (SPB-243): on the vc.mjs route,
      # the branch having moved to the server's latest, with Studio Pro's Pull and Update windows gone, is the result
      if ($head0 -and -not ($all | Where-Object { $_.Current.Name -in 'Pull', 'Update' })) {
        $h = G rev-parse HEAD 2>$null; $u = G rev-parse '@{u}' 2>$null
        if ($h -and $h -ne $head0 -and $h -eq $u -and -not (Combine-Open)) { $settled++ } else { $settled = 0 }
        # 10 s settled, so an Information box that is merely slow is still read and closed above
        if ($settled -ge 20) { 'updated'; return }
      }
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
    $r = Commit-Window $Message $Combine
    if ($r) { $r } else { 'committed' }
  }
}
} finally { Exit-UiInputLock }   # release the input lock however the script ends (SPB-250)
