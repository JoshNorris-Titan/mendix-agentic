# SPB-294 test harness (combine-short.test.mjs): runs the real Finish-Combine, Push-Combined, Push-Here, Backed-Out,
# Commit-Window and Expect (sp-merge.ps1) and Get-CommitWarningRefusal, Get-QuestionRefusal (ui.ps1) on stand-in windows
# with a fake clock and a stand-in git: no UI Automation, no Studio Pro, no repository. The windows and their words are
# the ones recorded on 11.12.6 (planning/reviews/spb-256-evidence/clash and spb-294-evidence). Prints one JSON array: per
# case, the result or failure, the buttons pressed (window:button), the windows left open, the pushes and the fake seconds.
param([Parameter(Mandatory)][string]$Scripts)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
function Fns($file) { $ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts $file), [ref]$null, [ref]$null); $ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) }
foreach ($f in @(@(Fns 'ui.ps1') + @(Fns 'uia.ps1')) | Where-Object Name -in 'Get-CommitWarningRefusal', 'Get-QuestionRefusal', 'Get-QuestionDocs', 'Test-UiaTimeout') { . ([scriptblock]::Create($f.Extent.Text)) }
foreach ($f in (Fns 'sp-merge.ps1') | Where-Object Name -in 'Finish-Combine', 'Combine-Begun', 'Get-OwnCommits', 'Get-MovedOn', 'Test-OwnCombine', 'Stop-NotBegun', 'Get-Holder', 'Pull-Instead', 'Pull-Here', 'Push-Combined', 'Push-Here', 'Server-State', 'End-Combined', 'Close-PushedBox', 'Main-Free', 'Backed-Out', 'Abort-Again', 'Commit-Window', 'Refuse-CommitWarning', 'Expect', 'Level', 'Clashing', 'Close-Message') { . ([scriptblock]::Create($f.Extent.Text)) }

$CT = @{ Button = 'Button' }
$script:start = [datetime]'2026-12-23T12:00:00'; $script:now = $script:start
function Get-Date { $script:now }
function Start-Sleep([int]$Seconds = 0, [int]$Milliseconds = 0) { $script:now = $script:now.AddSeconds($Seconds).AddMilliseconds($Milliseconds) }
$words = @{
  'Rebase complete' = "Your local commit(s) have been combined with the latest state of the server.`r`n`r`nTest your app and push your changes."
  'Information' = 'Your changes were pushed to the server successfully.'
  'Warning' = "The commit has been made, but updating the app has failed. You can retry updating it by using either 'Version Control -> Pull' or 'Version Control -> Update' menu item"
  'Question' = "The following documents contain unsaved changes. Do you want to save these changes and continue?`r`n`r`nMicroflow 'MyFirstModule.SUB_Order_Target'`r`nPage 'MyFirstModule.Home' Do not ask me again"
}
function Win($name) { [pscustomobject]@{ Name = $name; IsEnabled = $name -notin $script:off } }   # off: held by another window
function Read-Uia($el, $prop, [string]$what = '') { $el.$prop }
function Find-Button($d, [string]$name) { [pscustomobject]@{ Win = $d.Name; Btn = $name } }
function Find-In($d, [string]$name, $type = $null) { Find-Button $d $name }
function Get-Message($d) { if ($script:text.ContainsKey($d.Name)) { $script:text[$d.Name] } else { $words[$d.Name] } }
function Later {
  foreach ($l in @($script:later | Where-Object { $script:now -ge $_.At })) { & $l.Do }
  $script:later = @($script:later | Where-Object { $script:now -lt $_.At })
}
function Get-Dialogs($p) {
  Later; @($script:open | ForEach-Object { Win $_ })
}
function Wait-Dialog($p, [scriptblock]$match, [int]$seconds = 30) { $until = (Get-Date).AddSeconds($seconds); do { $d = Get-Dialogs $p | Where-Object $match | Select-Object -First 1; if ($d) { return $d }; Start-Sleep -Milliseconds 500 } until ((Get-Date) -gt $until); $null }
function After([double]$s, [scriptblock]$do) { $script:later += [pscustomobject]@{ At = $script:now.AddSeconds($s); Do = $do } }
function Shut($n) { $script:open = @($script:open | Where-Object { $_ -ne $n }) }
function Press($b, [string]$what = '') { $k = "$($b.Win):$($b.Btn)"; $script:pressed += $k; if (-not $script:stuck) { Shut $b.Win }; if ($script:on[$k]) { & $script:on[$k] } }
function Test-NoDesktop($e) { $false }
function Select-Radio($d, [string]$name) { $k = "$($d.Name):$name"; $script:pressed += $k; if ($script:on[$k]) { & $script:on[$k] } }
# Studio Pro's Pull is counted apart; $pullFrom: greyed out until then
function Invoke-Menu($p, [string]$menu, [string]$item) {
  if ($item -eq 'Pull*') { Later; if ($script:now -lt $script:pullFrom) { throw "$menu > $item is disabled" }; $script:pulls++; if ($script:noAsk) { & $pulled } else { $script:open += 'Pull' }; return }
  if ($script:now -lt $script:pushFrom) { throw "$menu > $item is disabled" }
  $script:pushes++; & $script:push
}
# the stand-in git: only the questions the code asks; server '' is a server that doesn't answer
function G {
  Later; $global:LASTEXITCODE = 0
  switch -Wildcard ("$args") {
    # as git: during a rebase HEAD is on no branch, and on the server's work
    'rev-parse HEAD' { if ($script:git.open -and -not $script:git.merge) { 'theirs' } else { $script:git.head }; break }
    'rev-parse HEAD^' { $script:git.parent; break }
    'log --format=%at/%s @{u}..HEAD' { $script:git.own; break }
    'rev-parse refs/heads/main' { $script:git.head; break }
    'fetch -q --no-tags --refmap= origin refs/heads/main' { $script:git.fetched = $true; break }
    'rev-parse --abbrev-ref HEAD' { if ($script:git.open -and -not $script:git.merge) { 'HEAD' } else { $script:git.branch }; break }
    'ls-remote origin refs/heads/*' { if (-not $script:git.server) { $global:LASTEXITCODE = 128 } elseif ($script:git.server -ne 'no-branch') { "$($script:git.server)`trefs/heads/main" }; break }
    'rev-parse @{u}' { 'theirs'; break }
    'status --porcelain --untracked-files=no' { $script:git.dirty; break }
    # the server's newer commits under HEAD: not before the combine
    'merge-base --is-ancestor @{u} HEAD' { $global:LASTEXITCODE = if ($script:git.combined) { 0 } else { 1 }; break }
    # theirs < mine < on-top-of-mine; someone-elses holds theirs only; those last two are known here once fetched;
    # never-known can't be fetched
    'merge-base --is-ancestor *' {
      $global:LASTEXITCODE = if ("$args" -match 'never-known' -or ("$args" -match 'on-top-of-mine|someone-elses' -and -not $script:git.fetched)) { 128 }
        elseif ("$($args[2])<$($args[3])" -in 'theirs<mine', 'theirs<another', 'theirs<rebased', 'mine<on-top-of-mine') { 0 } else { 1 }; break }
    'diff --name-only *' { 'mprcontents/1a/84/x.mxunit'; break }
    default { throw "the stand-in git wasn't told about: git $args" }
  }
}
function Combine-Open { [bool]$script:git.open }
# the real Fail, with only its exit made catchable: what it prints is what a case reports
. ([scriptblock]::Create((((Fns 'sp-merge.ps1') | Where-Object Name -eq 'Fail').Extent.Text -replace 'exit 1', "throw 'EXIT 1'")))
$script:FailThrows = $false
# the bar across the main window while a combine is open: Abort-Again finds the rebase's button in it, Merge-Bar the merge's
Add-Type 'public static class StandInAE { public static string ControlTypeProperty = "ControlType"; public static object Main; public static object FromHandle(object h) { return Main; } }'
$AE = [StandInAE]; $Desc = 'desc'
function Cond($a, $b) { }
function Find-Uia($el, $scope, $cond, [string]$what, [scriptblock]$where = $null, [switch]$First) { if ($script:git.open) { [pscustomobject]@{ Win = 'bar'; Btn = 'Abort Rebase'; Name = 'Abort Rebase' } | Where-Object $where } }
function Merge-Bar { if ($script:git.merge -eq 'done') { return [pscustomobject]@{ Text = 'Merge complete'; Commit = [pscustomobject]@{ Win = 'bar'; Btn = 'Commit' } } }; if ($script:git.open) { [pscustomobject]@{ Text = 'Merge'; Abort = [pscustomobject]@{ Win = 'bar'; Btn = 'Abort Merge' }; Commit = $null } } }
$p = [pscustomobject]@{ MainWindowHandle = 1 }; $branch0 = 'main'; $NoName = 'one without a name'; $checkout = 'stand-in'; $out = @()
$landsWithBox = { $script:git.server = 'mine'; $script:open += 'Information' }
# server: what it has when asked. push: what Studio Pro's own Push does. busy: its main window can't be used
function Case([string]$name, [string[]]$open, [scriptblock]$run, [hashtable]$on = @{}, [hashtable]$git = @{}, [double]$pushAfter = 0, [hashtable]$text = @{}, [scriptblock]$push = $landsWithBox, [switch]$stuck, [switch]$busy, [double]$pullAfter = 0) {
  $script:open = $open; $script:pressed = @(); $script:later = @(); $script:on = $on; $script:text = $text; $script:stuck = [bool]$stuck; $script:pushes = 0; $script:pulls = 0; $script:push = $push; [StandInAE]::Main = [pscustomobject]@{ IsEnabled = -not $busy }
  $script:git = @{ head = 'mine'; fetched = $false; server = 'theirs'; branch = 'main'; open = $false; own = '1/mine'; parent = 'before' }; $script:off = @(); $script:Left = $null; foreach ($k in $git.Keys) { $script:git[$k] = $git[$k] }
  $script:now = $script:start; $script:pushFrom = $script:start.AddSeconds($pushAfter); $script:pullFrom = $script:start.AddSeconds($pullAfter)
  $said = New-Object IO.StringWriter; $was = [Console]::Error; [Console]::SetError($said)
  $result = $null; $failed = try { $result = "$(& $run)"; $null } catch { if ("$_" -eq 'EXIT 1') { $said.ToString().TrimEnd() } else { "THREW: $_" } } finally { [Console]::SetError($was) }
  $script:out += [pscustomobject]@{ name = $name; result = $result; failed = $failed; pressed = @($script:pressed); open = @($script:open); pushes = $script:pushes; pulls = $script:pulls; seconds = ($script:now - $script:start).TotalSeconds }
}
$rebase = { Finish-Combine 'Rebase' }
$press = 'Rebase complete:Push without testing'
# the ordinary way: the window stays while the push goes, then says it went
Case 'pushes' @('Rebase complete') $rebase @{ $press = { $script:open = @('Rebase complete', 'Push changes'); $script:git.server = 'theirs'
  After 20 { $script:git.server = 'mine'; $script:open = @('Rebase complete'); $script:text['Rebase complete'] = 'Your changes were pushed to the server successfully.' } } }
# case 1: closed, and nothing was pushed
Case 'closes' @('Rebase complete') $rebase
Case 'closes-push-greyed' @('Rebase complete') $rebase -pushAfter 25
Case 'closes-push-never' @('Rebase complete') $rebase -pushAfter 9999
Case 'closes-server-moved' @('Rebase complete') $rebase @{ $press = { $script:git.server = 'someone-elses' } }
Case 'closes-other-branch' @('Rebase complete') $rebase @{ $press = { $script:git.branch = 'other' } }
Case 'closes-server-silent' @('Rebase complete') $rebase @{ $press = { $script:git.server = '' } }
Case 'closes-but-pushed' @('Rebase complete') $rebase @{ $press = { $script:git.server = 'mine' } }
# landed all the same: late, with Push greyed out and no window; with no box at all; under a colleague's newer push
Case 'lands-late' @('Rebase complete') $rebase @{ $press = { After 10 { $script:git.server = 'mine' } } } -pushAfter 9999
Case 'second-push-no-box' @('Rebase complete') $rebase -push { After 12 { $script:git.server = 'mine' } }
Case 'second-push-error-but-landed' @('Rebase complete') $rebase -push { $script:git.server = 'mine'; $script:open += 'Error' } -text @{ Error = 'Something went wrong' }
Case 'second-push-nothing' @('Rebase complete') $rebase -push { }
Case 'second-push-then-silent' @('Rebase complete') $rebase -push { $script:git.server = '' }
Case 'colleague-on-top' @('Rebase complete') $rebase @{ $press = { $script:git.server = 'on-top-of-mine' } }
Case 'branch-gone' @('Rebase complete') $rebase @{ $press = { $script:git.server = 'no-branch' } }
Case 'tip-never-known' @('Rebase complete') $rebase @{ $press = { $script:git.server = 'never-known' } }
# while Push is greyed out: the branch switched, the server moved
Case 'branch-switched-while-waiting' @('Rebase complete') $rebase @{ $press = { After 12 { $script:git.branch = 'other' } } } -pushAfter 25
Case 'server-moves-while-waiting' @('Rebase complete') $rebase @{ $press = { After 12 { $script:git.server = 'someone-elses' } } } -pushAfter 25
# the question on the second push; in place of the first; during the combine; an unlisted box after the press
Case 'second-push-unsaved' @('Rebase complete') $rebase -push { $script:open += 'Question' }
Case 'unsaved-after-press' @('Rebase complete') $rebase @{ $press = { $script:open += 'Question' } }
Case 'unsaved-during-combine' @('Question') $rebase
Case 'other-box-after-press' @('Rebase complete') $rebase @{ $press = { $script:open += 'Something new'; After 30 { $script:git.server = 'mine'; Shut 'Something new' } } }
Case 'other-box-stays' @('Rebase complete') $rebase @{ $press = { $script:open += 'Something new' } }
Case 'other-window-before' @('Find Results', 'Rebase complete') $rebase
Case 'pull-never-pushes' @('Rebase complete') { Finish-Combine 'Rebase' -local }
# case 2: committed, not updated
Case 'update-failed' @('Warning') $rebase
Case 'update-failed-stuck' @('Warning') $rebase -stuck
# case 3: the Question in place of the Commit window
Case 'unsaved' @('Question') { Commit-Window 'm' 'Rebase' }
Case 'unsaved-stuck' @('Question') { Commit-Window 'm' 'Rebase' } -stuck
$ask = 'The following documents contain unsaved changes. Do you want to save these changes and continue?'
Case 'unsaved-tick-first' @('Question') { Commit-Window 'm' } -text @{ Question = "Do not ask me again $ask`r`n`r`nMicroflow 'M.A'" }
Case 'unsaved-tick-between' @('Question') { Commit-Window 'm' } -text @{ Question = "$ask Do not ask me again Microflow 'M.A' Domain model 'M'" }
Case 'unsaved-unquoted' @('Question') { Commit-Window 'm' } -text @{ Question = "$ask`r`n`r`nNavigation`r`nSecurity Do not ask me again" }
Case 'unsaved-unnamed' @('Question') { Commit-Window 'm' } -text @{ Question = "$ask Do not ask me again" }
Case 'other-question' @('Question') { Commit-Window 'm' } -text @{ Question = 'Something else?' }
# case 4: git's abort fails on a locked index. $fails aborts do nothing; then one works. Between them Studio Pro shows its
# Rebase window for a few seconds and then nothing but the bar
$script:fails = 0
$abort = { $script:open += 'Abort rebase' }
$confirm = { $script:open += 'Rebase'; After 6 { Shut 'Rebase'; if ($script:fails -gt 0) { $script:fails-- } else { $script:git.open = $false } } }
$aborts = @{ 'Detected conflicts while rebase:Abort' = $abort; 'bar:Abort Rebase' = $abort; 'Abort rebase:Discard changes and abort rebase' = $confirm }
Case 'clash' @('Detected conflicts while rebase') $rebase $aborts @{ open = $true }
$script:fails = 1; Case 'clash-abort-fails-once' @('Detected conflicts while rebase') $rebase $aborts @{ open = $true }
$script:fails = 1; Case 'clash-other-window' @('Detected conflicts while rebase', 'Find Results') $rebase $aborts @{ open = $true }
$script:fails = 1; Case 'clash-main-held' @('Detected conflicts while rebase') $rebase $aborts @{ open = $true } -busy
$script:fails = 99; Case 'clash-abort-never-works' @('Detected conflicts while rebase') $rebase $aborts @{ open = $true }
# the same for a merge: the conflict window's Abort, then the bar's, each confirmed in a Warning
$script:fails = 1; $ask = { $script:open += 'Warning' }
Case 'merge-clash-abort-fails-once' @('Detected conflicts while merging') { Finish-Combine 'Merge' } @{ 'Detected conflicts while merging:Abort' = $ask; 'bar:Abort Merge' = $ask
  'Warning:Yes' = { $script:open += 'Merge'; After 6 { Shut 'Merge'; if ($script:fails -gt 0) { $script:fails-- } else { $script:git.open = $false } } } } @{ open = $true } -text @{ Warning = 'Are you sure you want to abort?' }
# SPB-312 (11.18.0): the commit made, its Commit window gone, and nothing after it: no window, no rebase, no error box
$commit = { Commit-Window 'm' 'Rebase' }; function Close-CommitUnpressed($p, $d, $why) { "UNPRESSED: $why" }; function Set-CommitMessage { }; function Pick-Radio { }
function Find-In($d, [string]$name, $type = $null) { if ($name -notlike 'Commit*andPush' -and $name -ne 'Commit and Push' -and ($name -ne 'Rebase' -or $d.Name -eq 'Pull')) { Find-Button $d $name } }
$made = { $script:git.head = 'mine' }; $was = @{ head = 'before' }
$pulled = { After 3 { $script:open += 'Rebase'; $script:git.open = $true }; After 6 { $script:git.open = $false; $script:git.combined = $true; Shut 'Rebase'; $script:open += 'Rebase complete' } }
$sent = { $script:open = @('Rebase complete'); $script:text['Rebase complete'] = 'Your changes were pushed to the server successfully.'; $script:git.server = 'mine' }
$cc = 'Commit:Commit and combine'; $all = @{ $cc = $made; 'Pull:Pull' = $pulled; $press = $sent }
Case 'never-begun' @('Commit') $commit $all $was
Case 'never-begun-crash-report' @('Commit', 'Crash Report') $commit $all $was
Case 'never-begun-pull-greyed' @('Commit') $commit $all $was -pullAfter 9999
Case 'never-begun-dirty' @('Commit') $commit $all @{ head = 'before'; dirty = ' M App.mpr' }
Case 'never-begun-held' @('Commit') $commit @{ $cc = { & $made; $script:open += 'Oops!' } } $was -busy
Case 'never-begun-other-branch' @('Commit') $commit @{ $cc = { & $made; $script:git.branch = 'other' } } $was
# one that is only slow: begins late, by itself, with or without Pull greyed out meanwhile; one whose window says it is going
Case 'begins-in-15s' @('Commit') $commit @{ $cc = { & $made; After 12 $pulled }; $press = $sent } $was
Case 'begins-while-pull-greyed' @('Commit') $commit @{ $cc = { & $made; After 30 $pulled }; $press = $sent } $was -pullAfter 9999
Case 'going-with-its-window' @('Commit') $commit @{ $cc = { & $made; $script:open += 'Progress'; After 60 { Shut 'Progress'; & $pulled } }; $press = $sent } $was
Case 'going-held-no-name' @('Commit') $commit @{ $cc = { & $made; [StandInAE]::Main.IsEnabled = $false; After 60 { [StandInAE]::Main.IsEnabled = $true; & $pulled } }; $press = $sent } $was
Case 'no-commit-made' @('Commit') $commit @{} $was
# looked at once, then changed while Pull is greyed out; at the Pull window; and after the rebase, before Push without testing
$switch = { $script:git.branch = 'other' }; $edit = { $script:git.dirty = ' M App.mpr' }; $more = { $script:git.head = 'another'; $script:git.own = '1/mine', '2/another' }
Case 'moves-greyed-branch' @('Commit') $commit @{ $cc = { & $made; After 28 $switch }; 'Pull:Pull' = $pulled; $press = $sent } $was -pullAfter 40
Case 'moves-greyed-files' @('Commit') $commit @{ $cc = { & $made; After 28 $edit }; 'Pull:Pull' = $pulled; $press = $sent } $was -pullAfter 40
Case 'moves-greyed-commit' @('Commit') $commit @{ $cc = { & $made; After 28 $more }; 'Pull:Pull' = $pulled; $press = $sent } $was -pullAfter 40
Case 'moves-at-window' @('Commit') $commit @{ $cc = $made; 'Pull:Rebase' = $switch; 'Pull:Pull' = $pulled; $press = $sent } $was
foreach ($c in @{ n = 'branch'; do = $switch }, @{ n = 'files'; do = $edit }, @{ n = 'commit'; do = $more }) { $late = $c.do; Case "moves-combined-$($c.n)" @('Commit') $commit @{ $cc = $made; 'Pull:Pull' = { After 3 { $script:open += 'Rebase complete'; $script:git.combined = $true; & $late } }; $press = $sent } $was }
# the commit's own rebase begins just as Pull is pressed: no Pull window ever comes
$script:noAsk = $true; Case 'begins-as-pull-is-pressed' @('Commit') $commit @{ $cc = $made; $press = $sent } $was; $script:noAsk = $false
# a rebase that begins, or begins and ends, between the last look and the press of Pull
$own = { $script:git.open = $true; $script:open += 'Rebase'; After 4 { $script:git.open = $false; $script:git.combined = $true; $script:git.head = 'mine'; Shut 'Rebase'; $script:open += 'Rebase complete' } }
foreach ($s in 20, 20.7, 21, 21.8, 22.5) { Case "gap-$s" @('Commit') $commit @{ $cc = { & $made; After $s $own }.GetNewClosure(); 'Pull:Pull' = $pulled; $press = $sent } $was }
# during one of the looks in Pull-Instead: $inLook runs when git is first asked for the commit before HEAD, for changed files, or for windows
$g = ${function:G}; $script:inLook = $null; function G { if ($script:inLook -and "$args" -like $script:at) { $do = $script:inLook; $script:inLook = $null; & $do }; & $g @args }
$quick = { $script:git.combined = $true; $script:git.head = 'rebased'; $script:git.parent = 'theirs'; $script:open += 'Rebase complete' }
foreach ($at in 'rev-parse HEAD^', 'rev-parse --abbrev-ref HEAD', 'status*') { $script:at = $at; $n = $at -replace '\W'
  $script:arm = $own; Case "gap-look-$n" @('Commit') $commit @{ $cc = { & $made; After 20 { $script:inLook = $script:arm } }; 'Pull:Pull' = $pulled; $press = $sent } $was
  $script:arm = $quick; Case "gap-done-$n" @('Commit') $commit @{ $cc = { & $made; After 20 { $script:inLook = $script:arm } }; 'Pull:Pull' = $pulled; $press = $sent } $was; $script:inLook = $null }
Case 'gap-done-no-window' @('Commit') $commit @{ $cc = { & $made; After 28 { $script:git.combined = $true; $script:git.head = 'rebased' } } } $was -pullAfter 9999
# the main window held by a window without a name, with another one open: before the commit, and since (held itself); one that holds it by name
$hold = { & $made; [StandInAE]::Main.IsEnabled = $false; After 60 { [StandInAE]::Main.IsEnabled = $true; & $pulled } }
Case 'going-held-find-results' @('Commit', 'Find Results') $commit @{ $cc = $hold; $press = $sent } $was
Case 'going-held-crash-report' @('Commit') $commit @{ $cc = { & $hold; $script:open += 'Crash Report'; $script:off = @('Crash Report') }; $press = $sent } $was
Case 'held-forever-no-name' @('Commit', 'Find Results') $commit @{ $cc = { & $made; [StandInAE]::Main.IsEnabled = $false } } $was
Case 'held-by-crash-report' @('Commit', 'Find Results') $commit @{ $cc = { & $made; $script:open += 'Crash Report'; [StandInAE]::Main.IsEnabled = $false } } $was
# another commit under the one Studio Pro is taken to have made; one made while Studio Pro's own Push is greyed out
Case 'moves-before-look' @('Commit') $commit @{ $cc = { & $made; $script:git.parent = 'another' }; 'Pull:Pull' = $pulled; $press = $sent } $was
Case 'moves-before-push' @('Commit') $commit @{ $cc = $made; 'Pull:Pull' = $pulled; $press = { After 6 $more } } $was -pushAfter 40
# the same by merge: made and pushed; and another commit, or branch, while the merge waits to be committed
$script:plain = $false; function Wait-CommitClosed { }
function Find-In($d, [string]$name, $type = $null) { if ($name -in 'CommitandPush', 'Commit and Push') { if ($script:plain) { Find-Button $d $name }; return }; if ($name -ne 'Rebase' -or $d.Name -eq 'Pull') { Find-Button $d $name } }
$merge = { $script:plain = $false; Commit-Window 'm' 'Merge' }; $barPress = { $script:plain = $true; $script:open += 'Commit' }
$landed = { $script:git.open = $false; $script:git.merge = $null; $script:git.combined = $true; $script:git.server = 'mine' }
$merging = { After 3 { $script:git.merge = 'going'; $script:git.open = $true }; After 6 { $script:git.merge = 'done' } }
Case 'merge-never-begun' @('Commit') $merge @{ $cc = $made; 'Pull:Pull' = $merging; 'bar:Commit' = $barPress; 'Commit:CommitandPush' = $landed } $was
Case 'merge-begins-in-gap' @('Commit') $merge @{ $cc = { & $made; After 21 $merging }; 'bar:Commit' = $barPress; 'Commit:CommitandPush' = $landed } $was -pullAfter 9999
foreach ($c in @{ n = 'branch'; do = $switch }, @{ n = 'commit'; do = $more }) { $late = $c.do; Case "merge-moves-$($c.n)" @('Commit') $merge @{ $cc = $made; 'Pull:Pull' = { & $merging; After 5 $late }; 'bar:Commit' = $barPress; 'Commit:CommitandPush' = $landed } $was }
# SPB-306: a box over the Commit window after the press is met at once, not after 90 s
function Close-AfterSignIn($p, $also, [string[]]$only) { $script:pressed += 'Sign In:Cancel'; Shut 'Sign In'; [pscustomobject]@{ Why = '' } }
function Get-SignInRefusal($r, [switch]$Started) { 'the sign-in box' }
Case 'sign-in-over-commit' @('Commit') $commit @{ $cc = { $script:open = @('Commit', 'Sign In') } } $was
$out | ConvertTo-Json -Depth 4 -Compress
