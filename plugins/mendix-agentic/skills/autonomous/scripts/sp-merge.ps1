# Studio Pro's own Version Control steps for merge.mjs, one per call. Studio Pro must be open on the app.
# Prints one result line; fails (exit 1) with Studio Pro's own message when a step doesn't end the expected way.
#   -Step pull                    Version Control > Pull. "updated" or "up to date"; with -Combine, "combined by
#                                 rebase|merge, not pushed"
#   -Step merge -Branch <b>       Merge Changes Here > Merge feature branch > <b>. "merged", or "conflict" (left open)
#   -Step abort                   aborts an open merge (the conflict window's Abort, or the merge bar's Abort Merge), Yes
#   -Step conclude -Message <m>   the merge bar's Commit, then Commit and Push with <m>
#   -Step revert -Revision <sha>  Revert a Commit with that revision; leaves the reverse changes uncommitted
#   -Step commit -Message <m>     Version Control > Commit, Commit and Push
#   -Step commit -Message <m> -Local   the same window's arrow > Commit locally: committed here, nothing pushed, also
#                                 when the server is ahead (SPB-047; vc.mjs only)
#   -Step check                   presses nothing: "ready", or fails when Studio Pro's session has no desktop or a
#                                 Windows question is open on the screen (vc.mjs)
#   -Step push                    Version Control > Push (n commit(s)), for commits not yet pushed. "pushed"
# -Combine Rebase|Merge (with -Mpr) on commit or pull: when the server has moved on, Studio Pro combines its work
#   with this branch's that way and a commit's result is pushed (a pull's isn't, below): the Commit window's Commit and combine, or the Pull window's
#   Pull. Rebase ends in "Rebase complete" (Push without testing); Merge in the "Merge complete" bar (its Commit, then
#   Commit and Push, keeping Studio Pro's own merge message). A pull's combine is never pushed (SPB-047): Rebase
#   complete's Finish, or the merge bar's Commit then Commit locally; the result waits here for a push. A clash is backed out (Abort, then the discard / Yes) and
#   the step fails with "CLASH: <files>". Without -Combine those windows are cancelled and the step fails, as before.
# -Mpr <path> finds the Studio Pro by the app file's lock instead of the autonomous block's app (vc.mjs).
# A Sign In box (no saved sign-in for the server) fails the step: only a person can answer it.
# The steps and window names were mapped in the studio-pro-box spikes (spikes/spb-027/dump-*.txt).
param([Parameter(Mandatory)][ValidateSet('pull', 'merge', 'abort', 'conclude', 'revert', 'commit', 'push', 'check')][string]$Step,
      [string]$App = '', [string]$Mpr = '', [string]$Branch, [string]$Message, [string]$Revision,
      [ValidateSet('', 'Rebase', 'Merge')][string]$Combine = '', [switch]$Local)
if ([Console]::IsOutputRedirected) { try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch { } }   # read as UTF-8, so a document's name comes through whole
. (Join-Path $PSScriptRoot 'ui.ps1')
try {   # the whole script holds the input lock; the finally at the end releases it
$script:FailThrows = $false   # Push-Combined: a failure of the push is caught, so the server can be asked first
function Fail($msg) { if ($script:FailThrows) { throw "$msg" }; [Console]::Error.WriteLine("FAILED: $msg"); exit 1 }
# -Mpr is vc.mjs's route, which runs only after the guard-vc hook's check; vc.mjs marks its calls with MENDIX_VC_RUN
if ($Mpr -and $env:MENDIX_VC_RUN -ne '1') { Fail '-Mpr is only for vc.mjs (mendix-agentic:version-control), which runs when Josh asks' }
if ($Combine -and -not $Mpr) { Fail '-Combine is only for vc.mjs (-Mpr)' }
if ($Local -and -not $Mpr) { Fail '-Local is only for vc.mjs (-Mpr)' }
$p = if ($Mpr) { Get-MprStudioPro $Mpr } else { Get-AppStudioPro $App }
# these steps start from a menu, so say at once when there's no desktop, not after a minute of retries. abort and conclude
# press buttons already showing, which may work without one: they are tried, so a park doesn't leave a merge open untried
if ($Step -notin 'abort', 'conclude') { try { Assert-DesktopConnected $p; Assert-NoWindowsPrompt } catch { Fail $_.Exception.Message } }
function Expect([string[]]$names, [int]$seconds) {
  $d = Wait-Dialog $p { (Read-Uia $_ Name) -in $names -or (Read-Uia $_ Name) -in 'Error', 'Sign In' } $seconds
  if (-not $d) { Fail "none of '$($names -join "', '")' within $seconds s" }
  # cancelled, Studio Pro goes on to open the step's window anyway (SPB-150): close that and the step's own windows too,
  # so nothing is left holding it. Only the Commit window comes before anything is done; after a push, merge, revert or
  # combine has been asked for, Studio Pro may still carry it out, so that failure says the step didn't finish
  # Only a window that asks before anything is done (Commit, Merge, Revert) is closed with the box; for any other step
  # (a push's result, a combine's windows) only the box is cancelled, and what is left open is named
  if ((Read-Uia $d Name) -eq 'Sign In') {
    $r = if (@($names | Where-Object { $_ -in 'Commit', 'Merge', 'Revert Committed Changes' })) { Close-AfterSignIn $p $names } else { Close-AfterSignIn $p -only 'Sign In' }
    Fail (Get-SignInRefusal $r -Started:($names -notcontains 'Commit'))
  }
  # an Error box: close it (it has OK or Close) and fail with Studio Pro's own words
  if ((Read-Uia $d Name) -eq 'Error') { $m = Get-Message $d; try { Close-Message $d } catch {}; Fail "Studio Pro: $m" }
  $d
}
# OK or Close, by name or (11.12.6, no names) by the text inside the button
function Close-Message($d) { $b = Find-Button $d 'OK'; if (-not $b) { $b = Find-Button $d 'Close' }; Press $b }
function Bar-Button([string]$name) {
  $main = $AE::FromHandle($p.MainWindowHandle)
  Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::Button) "the merge bar's $name button" { (Read-Uia $_ Name) -eq $name -and (Read-Uia $_ AutomationId) -eq 'button' } -First
}
# the Commit window gone, failing on an Error box Studio Pro shows instead, and refusing a Warning it asks after the
# button was pressed (SPB-050: never answered Yes)
function Wait-CommitClosed {
  $until = (Get-Date).AddMinutes(3); $signIn = $null
  do {
    Start-Sleep -Seconds 2
    $all = @(Get-Dialogs $p)
    $err = $all | Where-Object { (Read-Uia $_ Name) -eq 'Error' } | Select-Object -First 1
    if ($err) { Fail "Studio Pro: $(Get-Message $err)" }
    $warn = $all | Where-Object { (Read-Uia $_ Name) -eq 'Warning' } | Select-Object -First 1
    if ($warn) { Refuse-CommitWarning $warn }
    # SPB-150: the box can come again after the button (seen after Commit locally on 11.12.6, where the commit then went
    # on). Only the box is cancelled, never Studio Pro's own Commit, Committing or Pushing windows mid-commit, and the
    # wait goes on: a commit that settles is checked from git by the caller; one that doesn't fails as not finished
    if ($all | Where-Object { (Read-Uia $_ Name) -eq 'Sign In' }) { $signIn = Close-AfterSignIn $p -only 'Sign In' }
  } until (-not (Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Commit' }) -or (Get-Date) -gt $until)
  if (Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Commit' }) {
    if ($signIn) { Fail "$(Get-SignInRefusal $signIn -Started). Studio Pro's Commit window was still open after 3 minutes" }
    Fail 'the Commit window was still open after 3 minutes'
  }
}
# commit without pushing: the unnamed arrow right beside the main button (Commit and Push, or Commit and combine when
# the server is ahead) opens a menu whose "Commit locally" commits here only. Mapped on 11.12.6 and 11.15 (SPB-047).
# Opens the menu and returns its Commit locally item, for Commit-Window to press; throws when there is none. NO-LOCAL in
# the failure tells vc.mjs this Studio Pro has no way to commit without pushing.
function Find-CommitLocally($d, $main) {
  if (-not $main) { throw 'the Commit window has no Commit and Push or Commit and combine button' }
  # read with Read-Uia and searched with Find-Uia (SPB-118)
  $r = Read-Uia $main BoundingRectangle "where the Commit window's main button is"; $mainName = Read-Uia $main Name "the Commit window's main button"
  $arrow = Find-Uia $d $Desc (Cond $AE::ControlTypeProperty $CT::Button) "the arrow beside $mainName" { -not (Read-Uia $_ Name) -and ($br = Read-Uia $_ BoundingRectangle) -and $r -and
    [math]::Abs($br.Top - $r.Top) -lt 4 -and [math]::Abs($br.Left - $r.Right) -lt 4 } -First
  if (-not $arrow) { throw "NO-LOCAL: the Commit window has no arrow beside $mainName, so this Studio Pro can't commit without pushing" }
  # a greyed-out arrow (and main button): Studio Pro sees nothing to commit, which isn't a missing feature
  if (-not (Read-Uia $arrow IsEnabled "whether the arrow beside $mainName is enabled")) { throw "the Commit window's buttons are greyed out: Studio Pro sees nothing to commit" }
  Press $arrow
  $until = (Get-Date).AddSeconds(10); $item = $null
  do {
    Start-Sleep -Milliseconds 300
    $item = Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" | ForEach-Object { Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'the menu items beside Commit' } |
      Where-Object { (Read-Uia $_ Name) -eq 'Commit locally' -and (Read-Uia $_ IsEnabled) } | Select-Object -First 1
  } until ($item -or (Get-Date) -gt $until)
  if (-not $item) { throw "NO-LOCAL: the arrow beside $mainName offers no Commit locally, so this Studio Pro can't commit without pushing" }
  $item
}
# SPB-050: Studio Pro's "The project contains errors. Do you still want to commit?" Warning, before or after the
# Commit window: answered No and the step fails naming why (ui.ps1's Get-CommitWarningRefusal, shared with sp-commit.ps1)
function Refuse-CommitWarning($w) { Fail (Get-CommitWarningRefusal $p $w) }
function Commit-Window([string]$msg, [string]$combine = '', [switch]$local) {
  $d = Expect @('Commit', 'Warning', 'Question') 90
  # a name read that times out is a failure in the Commit window like any other below (SPB-200)
  $dName = try { Read-Uia $d Name 'the commit dialog''s name' } catch { Fail (Close-CommitUnpressed $p $d "$($_.Exception.Message)") }
  if ($dName -eq 'Warning') { Refuse-CommitWarning $d }
  if ($dName -eq 'Question') { Fail (Get-QuestionRefusal $p $d) }   # SPB-294: unsaved changes
  # SPB-200: from the window's arrival to the button press everything is in one try, and any failure there cancels the
  # window first and says whether it closed (ui.ps1 Close-CommitUnpressed): it is never left open with Commit and Push
  # waiting. The ids the spike mapped can be missing (11.12.6): then the window's one message box, and the button by
  # its name. An empty message keeps the one Studio Pro filled in (a merge's own "Merge commit").
  $press = $null; $then = 'commit'; $from = $null; $were = @()
  try {
    Set-CommitMessage $d $msg
    $b = Find-In $d 'CommitandPush' $CT::Button; if (-not $b) { $b = Find-In $d 'Commit and Push' $CT::Button }
    # the server has commits this branch lacks: the window offers only "Commit and combine" (rebase or merge)
    $cc = if (-not $b) { Find-In $d 'Commit and combine' $CT::Button }
    if ($local) { $press = Find-CommitLocally $d $(if ($b) { $b } else { $cc }); $then = 'local' }
    elseif ($cc -and -not $combine) { throw 'the server has commits this branch lacks, so Studio Pro would commit and combine them (rebase or merge); pull first' }
    elseif ($cc) { Pick-Radio $d $combine; $press = $cc; $then = 'combine' }
    elseif (-not $b) { throw 'no Commit and Push button in the Commit window' }
    else { $press = $b }
  } catch { Fail (Close-CommitUnpressed $p $d "$($_.Exception.Message)") }
  # a press that fails (Studio Pro not answering) may still have been taken: never read as nothing done
  $what = @{ local = 'Commit locally'; combine = 'Commit and combine'; commit = 'Commit and Push' }[$then]
  if ($then -eq 'combine') { $from = G rev-parse HEAD; $were = @(try { Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -ne 'Commit' } } catch { }) }
  try { Press $press $what } catch { Fail "pressing $what failed ($($_.Exception.Message)): the commit may still go through and Studio Pro's Commit window may be still open; read git log and look at Studio Pro before anything else" }
  if ($then -eq 'local') { Wait-CommitClosed; return 'committed locally' }
  if ($then -eq 'combine') {
    # the Commit window closes and the combine's own windows follow. A box that has to be answered can come over it: that is
    # Finish-Combine's at once, not after the 90 s (SPB-306)
    $until = (Get-Date).AddSeconds(90)
    while ((Get-Date) -lt $until) {
      $now = @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name })
      if ('Commit' -notin $now -or @($now | Where-Object { $_ -in 'Sign In', 'Error', 'Warning', 'Question' }).Count) { break }
      Start-Sleep -Milliseconds 500
    }
    return (Finish-Combine $combine -from $from -were $were)
  }
  Wait-CommitClosed
}

# an option button picked; throws when there is none or it won't stay picked
function Pick-Radio($d, [string]$name) {
  $r = Find-In $d $name $CT::RadioButton
  if (-not $r) { $wn = try { "the $(Read-Uia $d Name "a window's name") window" } catch { 'that window' }; throw "no $name option in $wn" }
  $r.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
  Start-Sleep -Milliseconds 500
  if (-not $r.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected) { throw "couldn't pick $name" }
}
# the Pull window's: a missing option cancels the window, and the step fails
function Select-Radio($d, [string]$name) {
  try { Pick-Radio $d $name } catch {
    $m = "$($_.Exception.Message)"
    if ($m -like 'no * option in *') { try { $c = Find-In $d 'Cancel' $CT::Button; if ($c) { Press $c } } catch { $m = "$m; its Cancel couldn't be pressed, so the window may be still open" } }
    Fail $m
  }
}
# Find-Button (a button by its name, or by the text inside it) is in ui.ps1
# the merge bar across the top of Studio Pro: its message, and the buttons in it (no ids on 11.12.6), found by its Abort Merge
function Merge-Bar {
  $main = $AE::FromHandle($p.MainWindowHandle)
  $abort = Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::Button) "the merge bar's Abort Merge button" { (Read-Uia $_ Name) -eq 'Abort Merge' } -First
  if (-not $abort) { return $null }
  # the buttons sit in a panel of their own; the bar's message is two levels up from them (11.12.6)
  $buttons = [Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($abort)
  $bar = [Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($buttons)
  $text = @(Find-Uia $bar $Desc (Cond $AE::ControlTypeProperty $CT::Text) "the merge bar's message" | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -like 'Merge*' -and $_ -ne 'Abort Merge' }) | Select-Object -First 1
  [pscustomobject]@{ Text = "$text"; Abort = $abort; Commit = (Find-Uia $buttons $Desc (Cond $AE::ControlTypeProperty $CT::Button) "the merge bar's Commit button" { (Read-Uia $_ Name) -eq 'Commit' } -First) }
}
$checkout = if ($Mpr) { Split-Path -Parent $Mpr }
# git in the checkout, read-only. ui.ps1 sets ErrorActionPreference Stop, under which Windows PowerShell 5.1 turns any
# stderr line from a native command (a warning, "no upstream") into a terminating error: here it's just no answer
# A command that asks the server gets a time limit and can't wait for a password: the caller holds the input lock. At the
# limit git and the helpers it started are stopped, by git's own process id; that is no answer (exit code 124). As in
# lib/net-git.mjs git gives up on a silent server by itself first, and a fetch starts no clean-up of the store: a stopped
# fetch can leave lock files.
# --no-optional-locks, and for diff its own setting: a look never takes .git/index.lock, which would make Studio Pro's own rebase fail.
function G {
  $ErrorActionPreference = 'Continue'
  if ($args[0] -notin 'ls-remote', 'fetch') { try { return (& git --no-optional-locks -c diff.autoRefreshIndex=false -C $checkout @args 2>$null) } catch { return $null } }
  $q = $null; $global:LASTEXITCODE = 128
  try {
    $i = New-Object Diagnostics.ProcessStartInfo 'git', ("-c http.lowSpeedLimit=1 -c http.lowSpeedTime=60 -c maintenance.auto=false -c gc.auto=0 $($args -join ' ')")
    $i.WorkingDirectory = $checkout; $i.UseShellExecute = $false; $i.CreateNoWindow = $true
    $i.RedirectStandardInput = $true; $i.RedirectStandardOutput = $true; $i.RedirectStandardError = $true
    $i.EnvironmentVariables['GIT_TERMINAL_PROMPT'] = '0'; $i.EnvironmentVariables['GCM_INTERACTIVE'] = 'never'
    $q = [Diagnostics.Process]::Start($i); $q.StandardInput.Close()
    $said = $q.StandardOutput.ReadToEndAsync(); $null = $q.StandardError.ReadToEndAsync()
    if (-not $q.WaitForExit($(if ($args[0] -eq 'fetch') { 300000 } else { 75000 }))) { $null = & taskkill /PID $q.Id /T /F 2>$null; $global:LASTEXITCODE = 124; return $null }
    if (-not $said.Wait(5000)) { $global:LASTEXITCODE = 124; return $null }   # its words didn't come: no answer either
    $text = $said.Result.Trim()
    $global:LASTEXITCODE = $q.ExitCode
    if ($text) { $text -split '\r?\n' }
  } catch { $null }
}
$branch0 = if ($checkout) { G rev-parse --abbrev-ref HEAD }   # the branch the step was asked for on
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
# What the server has of this branch's work, asked of the server: 'has' (our commit is its tip, or under newer work),
# 'lacks' (what it has is all here, and ours isn't there), 'newer' (it has work that isn't here, without ours), 'gone'
# (it answered that it has no such branch), or 'unknown' (it didn't answer, or git couldn't say). A tip this checkout
# doesn't know is fetched first: the branch's commits only, never the checkout's own refspecs, which can overwrite
# Studio Pro's unpushed notes.
function Server-State {
  $ref = "refs/heads/$branch0"
  $h = G rev-parse $ref
  $t = (G ls-remote origin $ref) -split '\s' | Select-Object -First 1
  if (-not $h -or $LASTEXITCODE) { return 'unknown' }
  if (-not $t) { return 'gone' }
  if ($t -eq $h) { return 'has' }
  # 0 yes, 1 no, anything else git couldn't say (set first: a git that never ran leaves the last one's)
  $under = { param($a, $b) $global:LASTEXITCODE = 128; $null = G merge-base --is-ancestor $a $b; $LASTEXITCODE }
  $ours = & $under $h $t
  if ($ours -gt 1) { $null = G fetch -q --no-tags '--refmap=' origin $ref; $ours = & $under $h $t }
  if ($ours -eq 0) { return 'has' }
  if ($ours -gt 1) { return 'unknown' }
  switch (& $under $t $h) { 0 { 'lacks' } 1 { 'newer' } default { 'unknown' } }
}
# The end of a combine whose push didn't end the ordinary way ($why): the server says which it was, never the windows.
function End-Combined([string]$how, [string]$why) {
  $s = 'unknown'
  for ($i = 0; $i -lt 2 -and $s -eq 'unknown'; $i++) { if ($i) { Start-Sleep -Seconds 3 }; $s = Server-State }
  if ($s -eq 'has') { return "combined by $how and pushed (the server has it, though Studio Pro's own word for it was missed: $why)" }
  Fail "$why. $(switch ($s) {
    'lacks' { "The work is combined here by $how, not pushed" }
    'newer' { "The work is combined here by $how, not pushed, and the server's $branch0 has newer work" }
    'gone' { "The work is combined here by $how, not pushed: the server has no branch $branch0 any more" }
    default { "The work is combined here by $how; whether it was pushed couldn't be told, since the server couldn't be asked" } })"
}
# Version Control > Push (n commit(s)) and its result: 'pushed', or the step fails. Studio Pro counts the commits to push
# a little after they're made, and Push is greyed out while it cleans its git store or pushes: tried for a minute, every
# $every s. The branch must still be the one the step began on, looked at right before each press. $asked (a combine's:
# Server-State): the server is asked then too, and only 'lacks' is pressed for; 'has' ends the wait, box or no box.
function Push-Here([int]$every = 10, [switch]$asked) {
  $until = (Get-Date).AddSeconds(60)
  while ($true) {
    $s = if ($asked) { Server-State } else { 'lacks' }
    if ($s -eq 'has') { Close-PushedBox; return 'landed' }
    if ($s -eq 'gone') { Fail "the server has no branch $branch0 any more, so nothing more was sent" }
    if ($s -eq 'newer') { Fail "the server's $branch0 has newer work now, so nothing more was sent" }
    if ($checkout -and ($b = G rev-parse --abbrev-ref HEAD) -ne $branch0) { Fail "the checkout is on $b now, not $branch0, so nothing more was sent" }
    if ($asked -and ($why = Get-MovedOn -combined)) { Fail "$why, so nothing more was sent" }
    if ($s -ne 'lacks') { if ((Get-Date) -gt $until) { Fail "the server couldn't be asked, so nothing more was sent" }; Start-Sleep -Seconds $every; continue }
    try { Invoke-Menu $p 'Version Control' 'Push (*'; break } catch { if (Test-NoDesktop $_) { Fail $_.Exception.Message }; if ((Get-Date) -gt $until) { Fail "Studio Pro shows nothing to push: $_" }; Start-Sleep -Seconds $every }
  }
  if ($asked) {
    $until = (Get-Date).AddSeconds(180); $box = $null
    while (-not $box) {
      $box = Wait-Dialog $p { (Read-Uia $_ Name) -in 'Information', 'Question', 'Error', 'Sign In' } 5
      if (-not $box -and (Server-State) -eq 'has') { Close-PushedBox; return 'landed' }
      if (-not $box -and (Get-Date) -gt $until) { Fail "Studio Pro's Push was pressed and it said nothing within 180 s" }
    }
  }
  $d = Expect @('Information', 'Question') 180
  if ((Read-Uia $d Name) -eq 'Question') { Fail (Get-QuestionRefusal $p $d 'push') }
  $m = Get-Message $d; Close-Message $d
  if ($m -like '*pushed to the server successfully*') { 'pushed' } else { Fail "unexpected: $m" }
}
# the server has it before Studio Pro has said so: its "pushed" box can still come, and would hold the next step
function Close-PushedBox {
  $d = Wait-Dialog $p { (Read-Uia $_ Name) -eq 'Information' -and (Get-Message $_) -like '*pushed to the server*' } 5
  if ($d) { try { Close-Message $d } catch {} }
}
# SPB-294: Studio Pro cleans its git store every 10th commit (mendix.commits-since-gc). When Rebase complete comes up
# while that runs, Push without testing can close the window and push nothing (11.12.6, tested-limits.md). The combined
# commits are here and the server has none of them. Pushed with Studio Pro's own Push, so with its own sign-in and never
# forced, and only when that sends just this: the branch the combine ran on, on top of everything the server has now.
function Push-Combined([string]$how) {
  $s = Server-State
  if ($s -eq 'has') { Close-PushedBox; return "combined by $how and pushed" }
  if ($s -ne 'lacks') { return (End-Combined $how 'Rebase complete closed without saying it pushed, so nothing more was sent') }
  $r = $null; $why = $null; $script:FailThrows = $true
  try { $r = Push-Here 3 -asked } catch { $why = "$($_.Exception.Message)" } finally { $script:FailThrows = $false }
  if ($r -eq 'landed') { return "combined by $how and pushed" }
  if ($r) { return "combined by $how and pushed (with Studio Pro's Push: Rebase complete had closed without pushing)" }
  # a Sign In box: Studio Pro may still push after it was cancelled, so vc.mjs waits and reads git (SPB-243)
  if ($why -match 'ask(s|ed) to sign in') { Fail $why }
  End-Combined $how $why
}
# SPB-294: Studio Pro's abort is git's own, and fails while another git process holds .git/index.lock ("Unable to create
# index.lock: File exists"). Studio Pro says nothing then: its Rebase window goes away and the rebase stays open, with
# "Abort Rebase" in the bar across its main window (11.12.6; the merge bar has Abort Merge). This presses that, and the
# same confirmation as the first time. False when there was nothing to press.
function Abort-Again([string]$how) {
  if ($how -eq 'merge') {
    $bar = Merge-Bar; if (-not $bar) { return $false }
    Press $bar.Abort; $ask = 'Warning'; $yes = 'Yes'
  } else {
    $b = Find-Uia ($AE::FromHandle($p.MainWindowHandle)) $Desc (Cond $AE::ControlTypeProperty $CT::Button) "the rebase bar's Abort Rebase button" { (Read-Uia $_ Name) -eq 'Abort Rebase' } -First
    if (-not $b) { return $false }
    Press $b; $ask = 'Abort rebase'; $yes = 'Discard changes and abort rebase'
  }
  $d = Wait-Dialog $p { (Read-Uia $_ Name) -eq $ask } 15
  if (-not $d) { return $false }
  Press (Find-Button $d $yes)
  $true
}
# a box that has to be answered first disables Studio Pro's main window
function Main-Free { [bool](Read-Uia ($AE::FromHandle($p.MainWindowHandle)) IsEnabled 'whether the main window can be used') }
# after the combine's Abort was confirmed: waits until git has nothing open. An abort that failed is one that is still
# open for 5 s with none of the combine's windows (one that is going keeps its Rebase or Merge window) and nothing holding
# the main window, whose bar has the button; it is pressed again, 3 times at most. Any other window (Find Results, say)
# doesn't matter.
function Backed-Out([string]$files, [string]$how) {
  if (-not $files) { $files = 'the same files' }
  $until = (Get-Date).AddSeconds(90); $calm = 0; $tries = 0; $again = 0; $why = ''
  while ((Combine-Open) -and (Get-Date) -lt $until) {
    Start-Sleep -Seconds 1
    $busy = try { [bool](Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -match '^(Rebase|Merge|Abort|Update|Warning|Detected conflicts)' }) -or -not (Main-Free) } catch { $true }
    if ($busy) { $calm = 0; continue }
    if (++$calm -lt 5 -or $tries -ge 3 -or -not (Combine-Open)) { continue }
    $calm = 0; $tries++
    try { if (Abort-Again $how) { $again++; $until = (Get-Date).AddSeconds(90) } } catch { $why = "; pressing it again failed: $($_.Exception.Message)" }
  }
  if (Combine-Open) {
    $tried = if ($again -or $why) { " (its Abort was pressed $($again + 1) times$why)" } else { '' }
    Fail "CLASH: you and the server both changed $files, and backing the $how out didn't finish$($tried): it is still open in Studio Pro for Josh to settle or abort"
  }
  Fail "CLASH: you and the server both changed $files, so Studio Pro couldn't combine them by $how. Backed out: the files are as they were before the $how."
}
# whether the server's newer commits (as last fetched) are under HEAD, or a rebase or merge is open; $null: git can't say
function Combine-Begun {
  if (Combine-Open) { return $true }
  $global:LASTEXITCODE = 128; $null = G merge-base --is-ancestor '@{u}' HEAD
  if ($LASTEXITCODE -le 1) { $LASTEXITCODE -eq 0 }
}
# SPB-312: Commit and combine made the commit, and nothing followed. On 11.18.0 Studio Pro's own pull after the commit can find
# itself switched off for a moment ("Unable to perform either hidden or inactive command" in its log); it never tries again.
# The rest of that combine, by Studio Pro's own Pull with the same choice (Rebase or Merge), then its own push: what Commit and
# combine was asked for. Nothing is pulled over a changed file, on another branch, or while Studio Pro has Pull greyed out: Pull can
# stay greyed out for a minute, so that is looked at again right before each press of Pull and of Push (Get-MovedOn).
$script:Left = $null   # what the commit left here (Head), and the commits that may be pushed (Commits); $null for any other step
function Get-OwnCommits { @(G log --format=%at/%s '@{u}..HEAD') }   # a rebase keeps both
# Why the checkout isn't as the commit left it; nothing when it is, or for any other step. -Combined: the combine is done, so HEAD is a
# new commit, and only what was here to push may be. -Merging: its files are waiting to be committed.
function Get-MovedOn([switch]$combined, [switch]$merging) {
  if (-not $script:Left) { return }
  $b = G rev-parse --abbrev-ref HEAD
  if ($b -ne $branch0) { return "the checkout isn't on $branch0 any more" }
  if ($combined) { if (-not (Combine-Begun) -or @(Get-OwnCommits | Where-Object { $_ -notin $script:Left.Commits }).Count) { return 'there are other commits here since' } }
  elseif ((G rev-parse HEAD) -ne $script:Left.Head) { return 'there are other commits here since' }
  if ($merging) { return }
  $global:LASTEXITCODE = 128; $dirty = G status --porcelain --untracked-files=no
  if ($LASTEXITCODE) { return "git couldn't say whether files have changed since" }
  if ($dirty) { return 'files have changed since the commit' }
}
# Whether the commit's own combine has begun after all, or has already finished: open in git, a window of its own, or the server's work
# under this branch. While a rebase is open git names no branch (it answers HEAD), so this is asked before anything is made of that.
function Test-OwnCombine([string]$how) {
  (Combine-Open) -or @(Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -match "^($how|$how complete|Detected conflicts while (rebase|merging))$" }).Count -or
    ((G rev-parse --abbrev-ref HEAD) -eq $branch0 -and (Combine-Begun))
}
# Fails as not combined, $why; only returns when the combine has begun meanwhile, for the caller to follow
function Stop-NotBegun([string]$how, [string]$none, [string]$why) { if (-not (Test-OwnCombine $how)) { Fail "$none, and $why" }; $script:Left.Late = $true }
# The window that holds the main one, by name; nothing when the main one can be used. One that was open before the commit doesn't: the
# Commit window could be opened then. A window that is held itself isn't the one either.
$NoName = 'one without a name'
function Get-Holder([string[]]$were = @()) {
  if (Main-Free) { return }
  $n = @(Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -and (Read-Uia $_ Name) -notin $were -and (Read-Uia $_ IsEnabled) -ne $false } | ForEach-Object { Read-Uia $_ Name })
  if ($n) { $n -join ', ' } else { $NoName }
}
function Pull-Instead([string]$how, [string]$from, [string[]]$were = @()) {
  $none = "NOT-COMBINED: Studio Pro made the commit but never began the $($how.ToLower()) with the server's newer work"
  $script:Left = @{ Head = G rev-parse HEAD; Commits = @(Get-OwnCommits); Were = $were }
  # Studio Pro's commit is right on top of what was here before
  if ((G rev-parse 'HEAD^') -ne $from -and (G rev-parse --abbrev-ref HEAD) -eq $branch0) { Stop-NotBegun $how $none "it wasn't pulled here because there are other commits here since" }
  if (-not $script:Left.Late -and ($why = Get-MovedOn)) { Stop-NotBegun $how $none "it wasn't pulled here because $why" }
  if (-not $script:Left.Late -and ($held = Get-Holder $were)) { Stop-NotBegun $how $none "a window holds Studio Pro ($held): close it there first" }
  $r = if ($script:Left.Late) { Finish-Combine $how } else { Pull-Here $how -push -none $none }
  # Pull had nothing to do ("up to date", say)
  if ($r -notlike 'combined by *') { Stop-NotBegun $how $none "its Pull then said: $r"; $r = Finish-Combine $how }
  if ($r -like 'combined by *' -and $script:Left.Late) { return "$r (the $($how.ToLower()) began late, by itself)" }
  if ($r -like 'combined by *') { return "$r (the $($how.ToLower()) hadn't begun 20 s after the commit, so Studio Pro's Pull was asked for it)" }
  $r
}
# after the combine started: follow Studio Pro to a pushed result, or back a clash out. A Crash Report box (Studio Pro's
# own, e.g. a portal look-up failing) is left alone. $from, $were (a commit's combine): HEAD, and the windows open, before its
# button was pressed. Begun, a rebase shows within about 5 s of the commit, so 20 s with no window of its own and nothing in git
# is one that never began (SPB-312).
function Finish-Combine([string]$how, [switch]$local, [string]$from = '', [string[]]$were = @()) {
  $until = (Get-Date).AddSeconds(300); $pushed = $false; $errSeen = $null; $infoClosed = $false; $shut = 0; $before = @(); $still = $null; $over = $null
  do {
    Start-Sleep -Milliseconds 700
    $all = @(Get-Dialogs $p)
    $s = $all | Where-Object { (Read-Uia $_ Name) -eq 'Sign In' } | Select-Object -First 1
    # a box during the combine: only the box is cancelled (never Pushing, Rebase complete...), and the combine may
    # still finish (unsettled); what is left open is named
    if ($s) { Fail (Get-SignInRefusal (Close-AfterSignIn $p -only 'Sign In') -Started) }
    # SPB-050: the errors Warning, if Studio Pro asks it during the combine's commit; SPB-294: "The commit has been made,
    # but updating the app has failed", which ends the combine before it began. The merge clash's own Warning
    # (abort the merge?) only comes after this loop presses Abort, and is answered there.
    $ew = $all | Where-Object { (Read-Uia $_ Name) -eq 'Warning' -and $(try { Get-Message $_ } catch { '' }) -match 'contains errors|updating the app has failed' } | Select-Object -First 1
    if ($ew) { Refuse-CommitWarning $ew }
    # SPB-294: unsaved changes, answered Cancel (any other Question is left, and named)
    $uq = $all | Where-Object { (Read-Uia $_ Name) -eq 'Question' } | Select-Object -First 1
    if ($uq) {
      if ($pushed) { return (End-Combined 'rebase' (Get-QuestionRefusal $p $uq 'push')) }
      Fail (Get-QuestionRefusal $p $uq $(if ($local) { 'pull' } else { 'combine' }))
    }
    $err = $all | Where-Object { (Read-Uia $_ Name) -eq 'Error' } | Select-Object -First 1
    if ($err) {
      $m = Get-Message $err; try { Close-Message $err } catch {}
      # a clash Studio Pro can't parse (both sides added the same file) comes as an Error first, then the usual clash
      # bar or window: with the combine open, keep going so it's backed out like any clash (review re-proof)
      if (-not (Combine-Open)) { if ($pushed) { return (End-Combined 'rebase' "Studio Pro: $m") }; Fail "Studio Pro: $m" }
      $soon = (Get-Date).AddSeconds(60); if ($soon -lt $until) { $until = $soon }
      $errSeen = $m
      continue
    }
    if ($from -and -not $pushed) {
      # a window of the combine's own, or a main window held by one without a name, is one still going
      $own = @($all | Where-Object { (Read-Uia $_ Name) -notin (@($were) + 'Crash Report', 'Oops!') }).Count
      if ($own -or (Get-Holder $were) -eq $NoName -or (G rev-parse HEAD) -in $null, $from -or (Combine-Begun) -ne $false) { $still = $null }
      elseif (-not $still) { $still = Get-Date }
      elseif (((Get-Date) - $still).TotalSeconds -ge 20) { return (Pull-Instead $how $from $were) }
    }
    # one that began late can be finished by the time it is looked at, with no window left to push it from
    if ($script:Left -and -not $pushed) {
      if (@($all | Where-Object { (Read-Uia $_ Name) -notin $script:Left.Were }).Count -or (Combine-Open) -or -not (Main-Free) -or -not (Combine-Begun)) { $over = $null }
      elseif (-not $over) { $over = Get-Date }
      elseif (((Get-Date) - $over).TotalSeconds -ge 20) { return (End-Combined $how.ToLower() "The $($how.ToLower()) is finished, and Studio Pro shows no window for its push") }
    }
    if ($how -eq 'Rebase') {
      $c = $all | Where-Object { (Read-Uia $_ Name) -eq 'Detected conflicts while rebase' } | Select-Object -First 1
      if ($c) {
        $files = Clashing
        Press (Find-Button $c 'Abort')
        $a = Expect @('Abort rebase') 30
        Press (Find-Button $a 'Discard changes and abort rebase')
        Backed-Out $files 'rebase'
      }
      $done = $all | Where-Object { (Read-Uia $_ Name) -eq 'Rebase complete' } | Select-Object -First 1
      if ($pushed -and -not $done -and -not (Combine-Open)) {
        # pushed, but the window closed without its message: the server's branch is the result
        # (asked at the first look only: a slow server's answer takes longer than all five, and Push-Combined asks again)
        if ($shut -eq 0 -and (Server-State) -eq 'has') { Close-PushedBox; return 'combined by rebase and pushed' }
        # SPB-294: closed and not pushed. A push that is going keeps its window (Rebase complete, Push changes) until its
        # message, so five looks, about 4 s, with nothing but the windows that were there before the press means there is
        # none. A window with another name may be the push's own on some version, so it is waited for.
        if ($all | Where-Object { (Read-Uia $_ Name) -notin $before }) { $shut = 0 } else { $shut++ }
        if ($shut -ge 5) { return (Push-Combined 'rebase') }
      } else { $shut = 0 }
      # a pull's combine stays here (SPB-047): Finish, not Push without testing
      if ($done -and $local) {
        $f = Find-Button $done 'Finish'
        if (-not $f) { Fail 'the rebase finished but Rebase complete has no Finish button; the combined commits are here, not pushed' }
        Press $f
        $soon = (Get-Date).AddSeconds(60)
        while (((Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Rebase complete' }) -or (Combine-Open)) -and (Get-Date) -lt $soon) { Start-Sleep -Milliseconds 500 }
        if (Combine-Open) { Fail 'Rebase complete closed but the rebase is still open' }
        return 'combined by rebase, not pushed'
      }
      if ($done) {
        $m = Get-Message $done
        # pushed: closing the box is tidying only, so a missing OK doesn't turn a push into a failure
        if ($m -like '*pushed to the server successfully*') { try { Press (Find-Button $done 'OK') } catch {}; return 'combined by rebase and pushed' }
        # every local commit was already on the server (the rebase dropped it as empty): nothing to push, and Push
        # without testing would just close the window with no message (re-proof R7/R8)
        if (-not $pushed -and (Level)) { try { Press (Find-Button $done 'Finish') } catch {}; return 'combined by rebase; nothing left to push' }
        if (-not $pushed) {
          $b = Find-Button $done 'Push without testing'
          if (-not $b) { Fail 'the rebase finished but Rebase complete has no Push without testing button; the combined commits are here, not pushed' }
          $before = @($all | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -notin 'Rebase complete', 'Information', 'Rebase' })
          if ($why = Get-MovedOn -combined) { try { Press (Find-Button $done 'Finish') } catch {}; return (End-Combined 'rebase' "Nothing was pushed, because $why") }
          Press $b; $pushed = $true
        }
      }
    } else {
      # a merge clash can also come as the window the merge step knows: its Abort, then Warning Yes
      $c = $all | Where-Object { (Read-Uia $_ Name) -eq 'Detected conflicts while merging' } | Select-Object -First 1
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
      if ($bar -and $bar.Text -like 'Merge complete*' -and -not ($all | Where-Object { (Read-Uia $_ Name) -eq 'Update' })) {
        # the pull's "The app was updated." box comes up with the bar; a Commit window opened under it wasn't found (SPB-047)
        $info = $all | Where-Object { (Read-Uia $_ Name) -eq 'Information' -and (Get-Message $_) -like '*was updated*' } | Select-Object -First 1
        if ($info -and -not $infoClosed) { $infoClosed = $true; try { Close-Message $info } catch {}; continue }
        if (-not $bar.Commit) { Fail 'the merge bar has no Commit button' }
        if ($why = Get-MovedOn -merging) { Fail "$why, so the merge wasn't committed or pushed: it is still open in Studio Pro for Josh to settle or abort" }
        Press $bar.Commit
        if ($local) {
          $null = Commit-Window '' '' -local
          if (Combine-Open) { Fail 'the merge commit window closed but the merge is still open' }
          return 'combined by merge, not pushed'
        }
        Commit-Window ''
        if (Combine-Open) { Fail 'the merge commit window closed but the merge is still open' }
        return 'combined by merge and pushed'
      }
    }
  } until ((Get-Date) -gt $until)
  $open = if (Combine-Open) { " The $($how.ToLower()) is still open in Studio Pro for Josh to settle or abort." } else { '' }
  $said = if ($errSeen) { " Studio Pro said: $errSeen" } else { '' }
  # the windows still showing, so nobody has to guess which one it waited on (SPB-294)
  $left = try { @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name } | Select-Object -Unique) -join ', ' } catch { '' }
  $showing = if ($left) { " Open in Studio Pro: $left." } else { '' }
  if ($(try { Get-Holder $were } catch { '' }) -eq $NoName) { $showing += ' A window without a name holds Studio Pro.' }
  if ($pushed -and -not $open) { return (End-Combined 'rebase' "Studio Pro didn't say within 300 s that it pushed.$showing$said".TrimEnd('.')) }
  Fail "the $($how.ToLower()) didn't finish in time; look at Studio Pro.$open$showing$said"
}

# Version Control > Pull and its result: "updated", "up to date", or with $how ("Rebase", "Merge") Finish-Combine's. $push: the combined
# work is pushed too, which only Pull-Instead asks for; $none: what it says first when Pull can't be used.
function Pull-Here([string]$how, [switch]$push, [string]$none = '') {
  # Pull is disabled for a moment while Studio Pro finishes a commit or push: try for a minute
  $until = (Get-Date).AddSeconds(60)
  $head0 = if ($checkout) { G rev-parse HEAD 2>$null }
  while ($true) { if ($why = Get-MovedOn) { Stop-NotBegun $how $none "it wasn't pulled here because $why"; return (Finish-Combine $how) }
    try { Invoke-Menu $p 'Version Control' 'Pull*'; break } catch { if (Test-NoDesktop $_) { Fail $_.Exception.Message }; if ((Get-Date) -gt $until) { $e = "Studio Pro's Pull isn't available: $_"; if (-not $push) { Fail $e }; Stop-NotBegun $how $none $e; return (Finish-Combine $how) }; Start-Sleep -Seconds 5
    # it began after all while Pull was greyed out: followed like any other
    if ($push -and (Test-OwnCombine $how)) { $script:Left.Late = $true; return (Finish-Combine $how) } } }
  # local commits not yet pushed: Studio Pro asks Rebase or Merge in a window named Pull. That's Josh's
  # choice: cancel and say so. Only that window has a Rebase option; any other window named Pull is waited out.
  # Every open window is looked at on each pass, so a lingering Pull window can't hide the Information box.
  $until = (Get-Date).AddSeconds(180); $d = $null; $settled = 0
  do {
    $all = @(Get-Dialogs $p)
    $s = $all | Where-Object { (Read-Uia $_ Name) -eq 'Sign In' } | Select-Object -First 1
    if ($s) { Fail (Get-SignInRefusal (Close-AfterSignIn $p -only 'Sign In') -Started) }
    $err = $all | Where-Object { (Read-Uia $_ Name) -eq 'Error' } | Select-Object -First 1
    if ($err) { $m = Get-Message $err; try { Close-Message $err } catch {}; Fail "Studio Pro: $m" }
    $uq = $all | Where-Object { (Read-Uia $_ Name) -eq 'Question' } | Select-Object -First 1
    if ($uq) { Fail (Get-QuestionRefusal $p $uq 'pull') }   # SPB-294: unsaved changes
    # a commit's own combine that began as Pull was pressed (SPB-312): followed like any other
    if ($push -and (Test-OwnCombine $how)) { return (Finish-Combine $how) }
    $q = $all | Where-Object { (Read-Uia $_ Name) -eq 'Pull' -and (Find-In $_ 'Rebase' $CT::RadioButton) } | Select-Object -First 1
    # a pull never pushes (SPB-047): the combined result stays here; -push is a commit's own combine (SPB-312)
    if ($q -and $how) {
      Select-Radio $q $how
      if ($why = Get-MovedOn) { try { Press (Find-In $q 'Cancel' $CT::Button) } catch {}; Stop-NotBegun $how $none "it wasn't pulled here because $why"; return (Finish-Combine $how) }
      Press (Find-Button $q 'Pull'); Finish-Combine $how -local:(-not $push); return
    }
    if ($q) { $c = Find-In $q 'Cancel' $CT::Button; if ($c) { Press $c }; Fail 'there are local commits not on the server, so Studio Pro asks whether to rebase or merge them, which is for Josh to pick: he pulls from Studio Pro' }
    $d = $all | Where-Object { (Read-Uia $_ Name) -eq 'Information' } | Select-Object -First 1
    if ($d) { break }
    # 11.12.6 sometimes reports a pull only as a notification, with no Information box: on the vc.mjs route,
    # the branch having moved to the server's latest, with Studio Pro's Pull and Update windows gone, is the result
    if ($head0 -and -not ($all | Where-Object { (Read-Uia $_ Name) -in 'Pull', 'Update' })) {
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

switch ($Step) {
  'check' { 'ready' }
  'pull' { Pull-Here $Combine }
  'merge' {
    if (-not $Branch) { Fail '-Branch is required' }
    Invoke-Menu $p 'Version Control' 'Merge Changes Here*'
    # Merge first checks the working copy; uncommitted changes (untracked files included) end in an Error
    $d = Expect @('Merge') 60
    $r = Find-In $d 'Merge feature branch' $CT::RadioButton
    $r.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Press (Find-In $d 'Next' $CT::Button)
    Start-Sleep -Seconds 1
    $cb = Find-Uia $d $Desc (Cond $AE::AutomationIdProperty 'Branchline') 'the branch line box' -First
    $cb.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Expand(); Start-Sleep -Seconds 1
    $items = @(Find-Uia $cb $Desc (Cond $AE::ControlTypeProperty $CT::ListItem) 'the branch lines')
    $hit = $items | Where-Object { (Read-Uia $_ Name) -eq $Branch -or @(Find-Uia $_ $Desc (Cond $AE::NameProperty $Branch) "the branch line '$Branch'").Count -gt 0 } | Select-Object -First 1
    if (-not $hit) { $cb.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Collapse(); Press (Find-In $d 'Cancel' $CT::Button); Fail "no branch line '$Branch' (have: $(($items | ForEach-Object { Read-Uia $_ Name }) -join ', '))" }
    $hit.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    $cb.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Collapse()
    Press (Find-In $d 'Merge' $CT::Button)
    $d = Expect @('Information', 'Detected conflicts while merging') 300
    if ((Read-Uia $d Name) -eq 'Information') { Close-Message $d; 'merged' } else { 'conflict' }
  }
  'abort' {
    $c = Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Detected conflicts while merging' } | Select-Object -First 1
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
    # the Revision box is read-only: pick the commit with Select…, whose grid lists commits by short hash
    Press (Find-In $d 'Select' $CT::Button)
    $short = $Revision.Substring(0, 7)
    $until = (Get-Date).AddSeconds(30)
    do { Start-Sleep -Seconds 1; $grid = Find-Uia $d $Desc (Cond $AE::AutomationIdProperty 'RevisionsGridControl') "the revision picker's list" -First } until ($grid -or (Get-Date) -gt $until)
    if (-not $grid) { Press (Find-In $d 'Cancel' $CT::Button); Fail 'the revision picker did not open' }
    $row = Find-Uia $grid $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) "commit $short in the revision picker" { @(Find-Uia $_ $Desc (Cond $AE::NameProperty $short) "commit $short's hash").Count -gt 0 } -First
    if (-not $row) { Fail "commit $short isn't in the picker's list (it shows the latest commits on this branch line)" }
    $row.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    # the picker sits inside the same window; its OK comes before the window's own OK
    Press (Find-Uia $d $Desc (Cond $AE::AutomationIdProperty 'OK') "the revision picker's OK" { (Read-Uia $_ ControlType) -eq $CT::Button } -First) "the revision picker's OK"
    Start-Sleep -Seconds 2
    $got = (Find-Uia $d $Desc (Cond $AE::AutomationIdProperty 'Revision') 'the Revision box' -First).GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
    if ($got -ne $Revision) { Press (Find-In $d 'Cancel' $CT::Button); Fail "the Revision box says '$got', not $Revision" }
    Press (Find-In $d 'OK' $CT::Button)
    # it merges the reverse into the working copy; a message or nothing may follow
    Start-Sleep -Seconds 10
    $m = Get-Dialogs $p | Select-Object -First 1
    if ($m -and (Read-Uia $m Name) -eq 'Error') { Fail "Studio Pro: $(Get-Message $m)" }
    if ($m) { "after revert: $((Read-Uia $m Name)): $(Get-Message $m)"; Close-Message $m } else { 'reverted (uncommitted)' }
  }
  'push' {
    Push-Here
  }
  'commit' {
    Invoke-Menu $p 'Version Control' 'Commit*'
    $r = Commit-Window $Message $Combine -local:$Local
    if ($r) { $r } else { 'committed' }
  }
}
} finally { Exit-UiInputLock }   # release the input lock however the script ends
