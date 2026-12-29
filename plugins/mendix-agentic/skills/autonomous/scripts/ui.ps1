# UI Automation helpers for the box's Studio Pro scripts. Dot-source it. Everything targets the Studio Pro that holds
# the app's .mpr.lock (config.ps1), never "the first studiopro", because another app may be open beside it.
# Taken from the studio-pro-box spike helpers; the lessons are in their comments.
$ErrorActionPreference = 'Stop'
# the UI Automation names and the bounded helpers (Find-Uia, Read-Uia, Invoke-Uia, Find-TopMenu...): uia.ps1 (SPB-095, SPB-118)
. (Join-Path $PSScriptRoot 'uia.ps1')

function Get-AppStudioPro([string]$App) {
  . (Join-Path $PSScriptRoot 'config.ps1'); $apps = Get-AutoConfig
  if (-not $App) { $App = $apps.app }
  $a = $apps.apps.$App
  if (-not $a) { throw "This workspace's app is '$($apps.app)', not '$App'" }
  $id = try { (Get-Content -LiteralPath "$($a.mpr).lock" -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
  $p = if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'studiopro' } }
  if (-not $p) { throw "$App isn't open in Studio Pro" }
  $p
}
# the Studio Pro that has this .mpr open, from its lock file, for a workspace with no autonomous block
function Get-MprStudioPro([string]$Mpr) {
  $id = try { (Get-Content -LiteralPath "$Mpr.lock" -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
  $p = if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'studiopro' } }
  if (-not $p) { throw "$Mpr isn't open in Studio Pro" }
  $p
}
# the dialogs of that Studio Pro: its other top-level windows, the windows inside its main one, and the windows those
# own (SPB-242: on 11.12.2 the version-control Sign In box opened INSIDE the Rebase window, whose child it is in UI
# Automation, and a look at the first two levels only never saw it: Finish-Combine waited its 300 s and blamed the
# rebase). uia.ps1's Get-InnerWindows finds those: owned windows only, a level at a time, never a dialog's whole tree.
# They come after the dialogs that hold them. If that inner look times out (a busy dialog), the dialogs already found
# are returned without it, as before SPB-242, rather than failing the caller's look. The toast window ("Notification
# Stack") is left out: its own Close button once took a click meant for a dialog.
function Get-Dialogs($p) {
  $main = $AE::FromHandle($p.MainWindowHandle)
  $outer = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" {
      (Read-Uia $_ NativeWindowHandle) -ne $p.MainWindowHandle -and ($dlgName = Read-Uia $_ Name) -and $dlgName -ne 'Notification Stack' }) +
    @(Find-Uia $main $Kids (Cond $AE::ControlTypeProperty $CT::Window) "the dialogs in Studio Pro's main window" {
      ($dlgName = Read-Uia $_ Name) -and $dlgName -ne 'Notification Stack' })
  $inner = @()
  try { foreach ($d in $outer) { $inner += @(Get-InnerWindows $d) } }
  catch { if (-not (Test-UiaTimeout $_) -and -not (Test-UiaGone $_)) { throw }; $inner = @() }
  @($outer) + @($inner)
}
function Wait-Dialog($p, [scriptblock]$match, [int]$seconds = 30) {
  $until = (Get-Date).AddSeconds($seconds)
  do { $d = Get-Dialogs $p | Where-Object $match | Select-Object -First 1; if ($d) { return $d }; Start-Sleep -Milliseconds 500 } until ((Get-Date) -gt $until)
  $null
}
# a menu item by name; refuses a disabled one
function Invoke-Menu($p, [string]$menu, [string]$itemLike) {
  Assert-DesktopConnected $p
  $main = $AE::FromHandle($p.MainWindowHandle)
  $m = Find-TopMenu $main $menu
  if (-not $m) { throw "$menu menu not found" }
  $ec = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern)
  try { $ec.Expand() } catch { if (Test-UiaTimeout $_) { throw (New-Object TimeoutException("Studio Pro didn't answer UI Automation while opening the $menu menu (0x80131505).")) }; throw }
  $until = (Get-Date).AddSeconds(5)
  try {
    do { Start-Sleep -Milliseconds 400; $i = Find-Uia $m $Desc $Any "$menu > $itemLike" { (Read-Uia $_ Name) -like $itemLike } -First } until ($i -or (Get-Date) -gt $until)
    if ($i) { $enabled = Read-Uia $i IsEnabled "whether $menu > $itemLike is enabled" }
  } catch { Close-Menu $ec $_; throw }
  if (-not $i) {
    # a menu that never opened has no items to find, which isn't the same as an item that isn't there
    $shut = "$(Read-Uia $m ([Windows.Automation.ExpandCollapsePattern]::ExpandCollapseStateProperty) "whether the $menu menu opened")" -eq 'Collapsed'
    Close-Menu $ec
    if ($shut) { throw "the $menu menu didn't open, so $itemLike couldn't be looked for" }
    throw "$menu > $itemLike not found"
  }
  if (-not $enabled) { Close-Menu $ec; throw "$menu > $itemLike is disabled" }
  Invoke-Uia $i "$menu > $itemLike"
}
# an element in a dialog by AutomationId or name, buttons first: a heading can share a button's name and id
function Find-In($dlg, [string]$name, $type = $null) {
  # (the dialog's own name isn't read for the message: on a Studio Pro that doesn't answer, that read would wait too)
  Find-Uia $dlg $Desc $Any "'$name' in a dialog" -First `
    { ((Read-Uia $_ AutomationId) -eq $name -or (Read-Uia $_ Name) -eq $name) -and (Read-Uia $_ IsEnabled) -and (-not $type -or (Read-Uia $_ ControlType) -eq $type) } `
    -sort { if ((Read-Uia $_ ControlType) -eq $CT::Button) { 0 } else { 1 } }
}
function Press($el, [string]$what = 'a button') { if (-not $el) { throw 'nothing to press' }; Invoke-Uia $el $what }
function Set-Text($el, [string]$text) {
  $v = $el.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern); $v.SetValue($text)
  if ($v.Current.Value -ne $text) { throw "read-back was '$($v.Current.Value)'" }
}
# SPB-200: Studio Pro's Commit window must never be left open behind a step that failed before pressing its button. Its
# main button is Commit and Push, so anyone who then presses it, or Enter, pushes. Brookfield, 2026-12-11: a one-off
# script picked the window's GroupBox (it has the id 'Message' too) instead of the text box, couldn't set the message
# and died with the window open; three minutes later the window was committed with the message "changes" and pushed.
# The callers (sp-commit.ps1 Get-CommitButton, sp-merge.ps1 Commit-Window) run everything from the window's arrival to
# the button press in one try, and any failure there comes here: the window is cancelled, then looked for again (up to
# 5 s), and the failure text says which: closed and nothing committed, or maybe still open. Never presses anything but
# Cancel; a Cancel that can't be found or pressed, or a look that fails, reads as maybe still open.
function Close-CommitUnpressed($p, $d, [string]$why) {
  # clean only when Cancel was found and pressed without error and afterwards no Commit, Committing or Pushing window
  # is seen: a window that went away some other way (someone pressed its button) isn't "nothing committed"
  $cancelled = $false
  try { $c = Find-In $d 'Cancel' $CT::Button; if ($c) { Press $c "the Commit window's Cancel"; $cancelled = $true } } catch { $cancelled = $false }
  $open = $true
  if ($cancelled) {
    for ($i = 0; $i -lt 10 -and $open; $i++) {
      Start-Sleep -Milliseconds 500
      try { $open = [bool](@(Get-Dialogs $p) | Where-Object { (Read-Uia $_ Name 'a window''s name') -in 'Commit', 'Committing', 'Pushing' }) } catch { $open = $true; break }
    }
  }
  if (-not $open) { return "$why. Studio Pro's Commit was cancelled before its button was pressed: nothing was committed" }
  "$why. Studio Pro's Commit window may be still open: close it with Cancel, never Commit and Push"
}
# The Commit window's message box filled in with $msg (an empty $msg leaves what Studio Pro put there, a merge's own
# "Merge commit"). The box by its id, typed as a text box (the GroupBox around it has the same id), or, when the ids are
# missing (11.12.6 on studio-box-2, SPB-150), the window's one enabled text box. Throws on any failure; the caller's
# catch closes the window (Close-CommitUnpressed).
function Set-CommitMessage($d, [string]$msg) {
  $e = Find-In $d 'Message' $CT::Edit
  if (-not $e) {
    $es = @(Find-Uia $d $Desc (Cond $AE::ControlTypeProperty $CT::Edit) "the Commit window's text boxes" { Read-Uia $_ IsEnabled })
    if ($es.Count -ne 1) { throw "the Commit window has $($es.Count) text boxes, not one message box" }
    $e = $es[0]
  }
  if ($msg) { try { Set-Text $e $msg } catch { throw "the commit message couldn't be set: $($_.Exception.Message)" } }
}
# the text of every message in a dialog (error and information boxes put it in an element with id "message")
# When the ids are missing (11.12.6), the dialog's texts other than its buttons' own words.
# Names are read with Read-Uia (SPB-118): a read Studio Pro doesn't answer is a named TimeoutException, not a blank message.
function Get-Message($dlg) {
  $el = Find-Uia $dlg $Desc (Cond $AE::AutomationIdProperty 'message') 'the message of a dialog' -First
  $m = if ($el) { Read-Uia $el Name 'the message of a dialog' }
  if ($m) { return $m }
  $buttons = @(Find-Uia $dlg $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'the buttons of a dialog' | ForEach-Object { Read-Uia $_ Name 'the name of a dialog button' })
  (@(Find-Uia $dlg $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'the texts of a dialog' | ForEach-Object { Read-Uia $_ Name 'the text of a dialog' } | Where-Object { $_ -and $_ -notin $buttons }) | Select-Object -Unique) -join ' '
}
# a button by its own name or, when it has none (11.12.6; 11.15's message boxes), by the text inside it ("_Yes" for Yes)
function Find-Button($d, [string]$name) {
  $b = Find-In $d $name $CT::Button
  if ($b) { return $b }
  Find-Uia $d $Desc (Cond $AE::ControlTypeProperty $CT::Button) "the '$name' button in a dialog" -First {
    (Read-Uia $_ IsEnabled) -and @(Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::Text) "the text of a button" { ((Read-Uia $_ Name) -replace '_', '') -eq $name }).Count }
}

# Studio Pro's version-control Sign In box (no saved sign-in for the server): only a person can answer it, so it is
# cancelled. Cancelling it doesn't end the step: Studio Pro goes on to "Prepare commit" and then opens its Commit window
# a few seconds later (about 4 s on 11.12.6, SPB-150), and a window left open holds Studio Pro (the next menu step, a
# save, closing it). So this presses Cancel (or OK on an Error) on the Sign In box and on every window the step opens
# after it, until none has shown for $quiet seconds (15: a margin over the 4 s measured), at most $seconds.
# $also: the step's own windows that ask before anything is done (Commit, Merge, Revert), closed the same way.
# $only: close just these instead. Once a step is under way the callers pass -only 'Sign In', so Studio Pro's own
# windows (Commit, Committing, Pushing, Pull, Rebase complete...) are never pressed mid-operation.
# $stop: windows of an operation somebody started (Committing, Pushing): once one is seen nothing more is pressed, and it is named.
# A Question passed in $also is only the unsaved-changes one; any other is left, and named.
# A Warning is never closed here: its answer is Get-CommitWarningRefusal's (never Yes); one left open is only named.
# Returns { Left; Why }: Left names what may still be open, Why says why (empty only when no window of that Studio Pro
# is open at all). Never clean when it can't be sure: any of its windows still open, listed or not (named, nothing
# pressed on one it doesn't know); the cap reached while windows kept coming back (the last one seen is named);
# Studio Pro not answering UI Automation; Studio Pro closing meanwhile. A window opening later than $quiet after the
# last one isn't seen (the known limit, studio-pro-authoring tested-limits.md).
# sp-commit.ps1 and sp-merge.ps1 share it.
function Close-AfterSignIn($p, [string[]]$also = @(), [int]$quiet = 15, [int]$seconds = 60, [string[]]$only = @(), [string[]]$stop = @()) {
  $names = @('Sign In', 'Prepare commit', 'Commit', 'Committing', 'Pushing', 'Error') + @($also | Where-Object { $_ })
  if ($only) { $names = @($only) }
  $names = @($names | Where-Object { $_ -ne 'Warning' })
  $until = (Get-Date).AddSeconds($seconds); $calm = (Get-Date).AddSeconds($quiet); $last = $null; $capped = $false
  try {
    do {
      $all = @(Get-Dialogs $p)
      $going = @($all | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -in $stop } | Select-Object -Unique)
      if ($going) { return [pscustomobject]@{ Left = $going; Why = "Studio Pro is $($going -join ' and ') something this didn't start, so nothing more was pressed" } }
      $w = @($all | Where-Object { ($n = Read-Uia $_ Name) -in $names -and ($n -ne 'Question' -or "$(Get-Message $_)" -like '*contain unsaved changes*') })
      foreach ($d in $w) {
        $last = Read-Uia $d Name
        $c = Find-In $d 'Cancel' $CT::Button; if (-not $c) { $c = Find-Button $d 'OK' }
        try { if ($c) { Press $c } else { $d.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern).Close() } } catch { if (Test-UiaTimeout $_) { throw } }
      }
      if ($w) { $calm = (Get-Date).AddSeconds($quiet) }
      Start-Sleep -Milliseconds 500
      if ((Get-Date) -gt $until -and (Get-Date) -le $calm) { $capped = $true }
    } until ((Get-Date) -gt $calm -or (Get-Date) -gt $until)
    # every window of that Studio Pro still open, whether this closes it or not
    $open = @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ } | Select-Object -Unique)
  } catch {
    $what = if ($last) { $last } else { 'Sign In' }
    if (Test-UiaGone $_) { return [pscustomobject]@{ Left = @($what); Why = "Studio Pro's windows went away while they were being closed (did Studio Pro close?), so the step didn't finish cleanly and its $what window may be still open" } }
    if (-not (Test-UiaTimeout $_) -and $_.Exception -isnot [TimeoutException]) { throw }
    return [pscustomobject]@{ Left = @($what); Why = "Studio Pro didn't answer UI Automation while its windows were being closed, so its $what window may be still open" }
  }
  $why = @()
  $listed = @($open | Where-Object { $_ -in $names }); $other = @($open | Where-Object { $_ -notin $names })
  if ($listed) { $why += "Studio Pro's $($listed -join ', ') window is still open" }
  if ($capped -and $last -notin $listed) { $why += "Studio Pro's $last window kept opening again for $seconds s and may be still open" }
  if ($other) { $why += "Studio Pro's $($other -join ', ') window may be still open (left as it is)" }
  $left = @(@($listed) + @($other) + @(if ($capped -and $last -notin $listed) { $last }) | Where-Object { $_ })
  [pscustomobject]@{ Left = $left; Why = ($why -join '; ') }
}
# the failure for a step that met the Sign In box, after Close-AfterSignIn ($r). -Started: the box came after the
# step was under way, so the step may still finish: "didn't finish", never "nothing done"
function Get-SignInRefusal($r, [switch]$Started) {
  $m = "Studio Pro asks to sign in to the version control server; sign in once in Studio Pro with 'Keep me signed in', then ask again"
  if ($Started) { $m = "the step didn't finish: Studio Pro asked to sign in to the version control server after the step had started, and the box was cancelled, so Studio Pro may still finish it: check git log and the server before running it again. Sign in once in Studio Pro with 'Keep me signed in'" }
  if ($r -and $r.Why) { "$m. $($r.Why): look at Studio Pro and deal with it there first" } else { $m }
}

# SPB-050: when the app has errors, Studio Pro's Commit asks a Warning, "The project contains errors. Do you still
# want to commit?" (_Yes / _No, named only by their text; seen on 11.15), before its Commit window or after. Never Yes:
# an app with errors isn't committed (the ticket's recommended answer, taken under the run's standing pre-approval).
# This answers No (or Cancel), waits for it to close, and returns the failure to report, without "FAILED: " (the
# caller fails or throws with it). sp-merge.ps1 (vc.mjs) and sp-commit.ps1 (commit.mjs) share it. Anything that
# leaves the outcome open (not answered, still open, gone before it could be read) says "still open" or "didn't
# finish", which vc.mjs reads as unsettled (lib/vc-pass.mjs UNSETTLED), so Josh's ask stays spent.
function Get-CommitWarningRefusal($p, $w) {
  # a look that times out (Studio Pro not answering UI Automation, SPB-095) counts as still open: never as closed
  $openNow = { try { [bool](@(Get-Dialogs $p) | Where-Object { (Read-Uia $_ Name) -eq 'Warning' }) } catch { $true } }
  # the button texts (_Yes _No) aren't part of the question
  $m = try { ((Get-Message $w) -replace '(\s+_\w+)+\s*$', '').Trim() } catch { if (Test-UiaTimeout $_) { 'TIMEOUT' } else { $null } }
  if ($m -eq 'TIMEOUT') {
    return "the step didn't finish: Studio Pro showed a Warning before committing and didn't answer UI Automation while it was read, so it wasn't answered here and may be still open. Answer it No in Studio Pro and check git log before committing again"
  }
  if ($null -eq $m) {
    return "the step didn't finish: Studio Pro showed a Warning before committing that closed before it could be read or answered here, so whether anything was committed is unknown. Look at Studio Pro and git log before committing again; if it is still open, answer it No"
  }
  # SPB-294: told after the button, not asked before it: the commit is made, its combine isn't. OK is its only button
  if ($m -like '*updating the app has failed*') {
    try { Press (Find-Button $w 'OK') 'the Warning''s OK' } catch {}
    $until = (Get-Date).AddSeconds(15)
    while ((& $openNow) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 500 }
    $left = if (& $openNow) { '. Its Warning is still open in Studio Pro: press OK there' } else { '' }
    return "NOT-COMBINED: Studio Pro made the commit but couldn't update the app with the server's newer work, so nothing was combined or pushed (it said: '$($m -replace '\s+', ' ')')$left"
  }
  $b = try { Find-Button $w 'No' } catch { $null }; if (-not $b) { $b = try { Find-Button $w 'Cancel' } catch { $null } }
  $pressed = $false
  if ($b) { try { Press $b 'the Warning''s No'; $pressed = $true } catch {} }
  $until = (Get-Date).AddSeconds(15)
  while ((& $openNow) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 500 }
  $open = & $openNow
  $errors = $m -like '*contains errors*'
  if ($pressed -and -not $open) {
    if ($errors) { return 'ERRORS: the app has errors, so nothing was committed (Studio Pro asked whether to commit anyway and was answered No). Fix them (check-all.mjs, mx check), then commit again.' }
    return "Studio Pro asked before committing: '$m'. Answered No; nothing was committed."
  }
  $what = if ($pressed) { "No was pressed but the Warning is still open in Studio Pro: answer it No there" }
          elseif ($open) { "it was NOT answered (no No or Cancel button could be pressed) and is still open in Studio Pro: answer it No there" }
          else { "the step didn't finish: it was NOT answered here (no No or Cancel button could be pressed) and closed on its own, so whether anything was committed is unknown: check git log before committing again" }
  if ($errors) { return "ERRORS: the app has errors and Studio Pro asks whether to commit anyway; $what." }
  "Studio Pro asked before committing: '$m'; $what."
}

# The documents of that question, one a line after it, each as Studio Pro wrote it ("Microflow 'M.F'", "Navigation"). The words of its tick
# box and buttons can come before or after them, and are taken off only outside the quotes: a document can be named M.ACT_Order_Cancel.
function Get-QuestionDocs([string]$raw) {
  if ($raw -notmatch '(?s)continue\?(.*)$') { return }
  $plain = { param($s) ($s -replace '(?<![\w.])_?(Do not ask me again|Save and continue|Cancel)\b', ' ' -replace '\s+', ' ').Trim() }
  foreach ($l in @($Matches[1] -split '[\r\n]+')) {
    $i = $l.IndexOf("'"); $j = $l.LastIndexOf("'")
    $d = if ($j -gt $i) { "$(& $plain $l.Substring(0, $i)) $($l.Substring($i, $j - $i + 1)) $(& $plain $l.Substring($j + 1))".Trim() } else { & $plain $l }
    if ($d) { $d }
  }
}
# SPB-294: Studio Pro's Question "The following documents contain unsaved changes. Do you want to save these changes and
# continue?" (Save and continue / Cancel), seen on 11.12.6 in place of the Commit window. Answered Cancel, so the step it
# was asked for ($what: commit, pull, push) goes no further; returns the failure to report, on one line (vc.mjs reads
# one). Any other Question is named and left as it is. Shared by sp-merge.ps1 and sp-commit.ps1.
function Get-QuestionRefusal($p, $q, [string]$what = 'commit') {
  $raw = try { "$(Get-Message $q)" } catch { '' }; $m = ($raw -replace '\s+', ' ').Trim()
  if ($m -notlike '*contain unsaved changes*') { return "Studio Pro asks a Question this can't answer: '$m'. It is still open in Studio Pro: answer it there first" }
  $docs = @(Get-QuestionDocs $raw) -join ', '
  $pressed = $false
  try { Press (Find-Button $q 'Cancel') 'the Question''s Cancel'; $pressed = $true } catch {}
  # a look that times out counts as still open; a window of the step opening after the Cancel is named too
  $open = $null; $calm = 0; $until = (Get-Date).AddSeconds(15)
  do {
    Start-Sleep -Milliseconds 500
    $open = try { @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -in 'Question', 'Prepare commit', 'Commit', 'Pull' }) -join ', ' } catch { 'Question' }
    if ($open) { $calm = 0 } else { $calm++ }
  } until ($calm -ge 4 -or (Get-Date) -gt $until)
  $named = if ($docs) { " in $docs" } else { " (it said: '$m')" }
  if ($pressed -and -not $open) { return "UNSAVED: Studio Pro has unsaved changes$named and asked to save them before the $what. It was answered Cancel, so the $what didn't go ahead" }
  if (-not $open) { $open = 'Question' }
  "UNSAVED: Studio Pro has unsaved changes$named and asked to save them before the $what. Its $open window is still open in Studio Pro: press Cancel there"
}

# SPB-301: a document open in a tab and changed through the model service is on disk at once, but Studio Pro goes on taking it
# for unsaved: its tab never shown since the app opened (11.12.6), or any tab (11.17.0), and File > Save All stays greyed
# out. Its commit asks about it then, every time. So the commit's own question is raised and answered Save and continue, which
# saves every document it names, and the Commit window that follows is cancelled: nothing is committed or fetched into the app.
# Only save-app.ps1 -ForCommit calls this. A pull, a push and a run ask the same question, so it is only answered when no window
# at all was open just before the menu was pressed. $by: when all of it is over, the closing too, as long as Studio Pro answers
# UI Automation; the menu isn't pressed later than 65 s before it. Returns { State; Docs; Why; Left; Note }: 'saved' (Docs; the
# question went and $mpr changed after the press), 'clean' (Studio Pro asked nothing), or 'unknown' (Why). Left: a window that
# may still be open, whatever the state. Stop: its commit showed an Error or another window it shouldn't, so a commit won't go well. Note: an Error after a save, or that the app has errors. A session without a desktop is thrown.
# $only (Read-SuiteChanges, SPB-328): only when every document it names is one of these is it saved; else the question is answered
# Cancel and the state is 'theirs' (Docs: the others), since those can hold what a person is still working on.
function Save-ByCommitQuestion($p, [string]$mpr, [datetime]$by, $only = $null) {
  $tried = $false; $first = $null; $menu = $false; $state = 'unknown'; $docs = ''; $why = ''; $note = ''; $name = ''; $stop = $false
  # any window but the progress ones before the Commit window: none was open, so it comes from this commit
  $next = { param([datetime]$until) Wait-Dialog $p { (Read-Uia $_ Name) -notin 'Prepare commit', 'Progress' } ([int][Math]::Max(1, ($until - (Get-Date)).TotalSeconds)) }
  $says = { param($d) ("$(Get-Message $d)" -replace '\s+', ' ').Trim() }
  # with no desktop its windows can't be seen or closed: that is no answer
  $desktop = { try { Assert-DesktopConnected $p } catch { throw "$($_.Exception.Message)$(if ($menu) { '. Studio Pro''s Commit window may still be open there: close it with Cancel, never Commit' })" } }
  try {
    # a save's own Progress window goes by itself (still there just after Save All on 11.12.2): waited for, so none is open then either
    $wait = (Get-Date).AddSeconds(15)
    while ($true) {
      $open = @(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name })
      if (-not $open.Count -or @($open | Where-Object { $_ -ne 'Progress' }).Count -or (Get-Date) -gt $wait) { break }
      Start-Sleep -Milliseconds 500
    }
    if ($open.Count) { throw "Studio Pro has a window open ($($open -join ', '))" }
    # greyed out for a moment while Studio Pro reads the checkout's state (seen on 11.17.0 just after it opened)
    while ($true) {
      # tried once at least when getting here took long, as long as there is time for its windows
      if ((Get-Date) -gt $by.AddSeconds($(if ($tried) { -65 } else { -55 }))) { throw "Studio Pro's Commit couldn't be opened in time$(if ($why) { " ($why)" })" }
      $tried = $true
      try { Invoke-Menu $p 'Version Control' 'Commit*'; $menu = $true; $why = ''; break } catch { $why = "$($_.Exception.Message)"; if ($why -notlike '* is disabled') { throw }; Start-Sleep -Seconds 3 }
    }
    $first = & $next $by.AddSeconds(-45)
    if (-not $first) { & $desktop; $why = 'Studio Pro''s Commit showed no window in time' }
    else { $name = Read-Uia $first Name }
    $raw = if ($name -eq 'Question') { "$(Get-Message $first)" }
    if ($raw -like '*contain unsaved changes*') {
      $all = @(Get-QuestionDocs $raw); $docs = $all -join ', '
      $others = if ($null -ne $only) { @($all | Where-Object { -not (Test-SuiteChanged $only $_) }) -join ', ' }
      if (-not $docs) { $docs = 'documents it didn''t name'; if ($null -ne $only) { $others = $docs } }
      if ($others) {
        $said = Get-QuestionRefusal $p $first
        if ($said -like '* still open *') { $why = $said } else { $state = 'theirs'; $docs = $others; $name = 'Commit' }   # 'Commit': nothing else is coming
      }
      else {
        if ($null -ne $only) { [Console]::Out.WriteLine("SAVING: $docs"); [Console]::Out.Flush() }   # known also when this is stopped before its end
        $was = (Get-Item -LiteralPath $mpr).LastWriteTimeUtc
        Press (Find-Button $first 'Save and continue') 'the question''s Save and continue'
        $gone = $null
        do {
          Start-Sleep -Milliseconds 500
          if (-not $gone -and -not @(Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Question' }).Count) { $gone = Get-Date }
          $moved = (Get-Item -LiteralPath $mpr).LastWriteTimeUtc -gt $was
        } until (($gone -and ($moved -or (Get-Date) -gt $gone.AddSeconds(10))) -or (Get-Date) -gt $by.AddSeconds(-30))
        if (-not $gone) { $why = "Studio Pro's question about $docs is still open after Save and continue was pressed" }
        else {
          if ($moved) { $state = 'saved' } else { $why = "Studio Pro's question about $docs went after Save and continue, but the app's .mpr didn't change" }
          $first = & $next $by.AddSeconds(-20); $name = if ($first) { Read-Uia $first Name } else { '' }
          if (-not $first) { & $desktop }
          elseif ($name -notin 'Commit', 'Sign In', 'Warning') { $stop = $true; $note = "Studio Pro's commit then showed $name`: '$(& $says $first)'"; if (-not $moved) { $why = "$why. $note" } }
        }
      }
    }
    elseif ($name -in 'Commit', 'Sign In') { $state = 'clean' }   # the question comes before these, at once (11.12.6, 11.15.0 and 11.17.0)
    elseif ($name -and $name -ne 'Warning') { $stop = $true; $why = "Studio Pro's commit showed $name`: '$(& $says $first)'" }
    # Studio Pro looks for errors last, after its question and its sign-in, so this Warning first means it had nothing to ask
    if ($name -eq 'Warning') {
      $said = Get-CommitWarningRefusal $p $first; $errors = $said -like 'ERRORS:*'
      if ($errors) { $note = 'The app has errors: a commit warns of them (answered No here)' }
      if (-not $docs) { if ($errors) { $state = 'clean' } else { $why = $said } }
    }
  } catch {
    if (Test-NoDesktop $_) { throw }
    if ($state -notin 'saved', 'theirs') { $state = 'unknown' }
    $why = "$($_.Exception.Message)"
  }
  # the commit goes no further: its window, or the Sign In box and what follows it, is cancelled, and an Error closed; also when no
  # window was seen in time, since one can still come (its question then gets Cancel). Any other window is left, and named; so is a commit or push somebody started meanwhile
  $left = ''
  if ($menu) { try {
      $shut = { $s = [int][Math]::Max(5, ($by - (Get-Date)).TotalSeconds); $c = Close-AfterSignIn $p -stop 'Committing', 'Pushing' -also $(if (-not $first) { 'Question' }) -quiet ([Math]::Min($s - 1, $(if ($name -in 'Commit', 'Warning') { 3 } else { 15 }))) -seconds $s; $script:going = [bool]($c.Left | Where-Object { $_ -in 'Committing', 'Pushing' }); "$($c.Why)" }
      $left = & $shut
      # the errors Warning can come after the cancelled Sign In box: answered No
      $warns = if ($left -and -not $script:going) { Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Warning' } | Select-Object -First 1 }
      if ($warns) { $null = Get-CommitWarningRefusal $p $warns; $name = 'Warning'; $left = & $shut }
      # 11.12.2 with no sign-in saved can't show its Commit window after the cancelled box: "Oops! ... (Parameter 'fileChanges')",
      # which only tells that, and would hold Studio Pro; its Close is pressed
      $oops = if ($left -and -not $script:going) { Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Oops!' -and "$(Get-Message $_)" -like '*fileChanges*' } | Select-Object -First 1 }
      if ($oops) { Press (Find-Button $oops 'Close') 'the Oops! box''s Close'; $name = 'Commit'; $left = & $shut }
    } catch { $left = 'Studio Pro''s Commit window may be still open' }
    & $desktop }   # dropped meanwhile, its windows only looked closed
  [pscustomobject]@{ State = $state; Docs = $docs; Why = $why; Left = $left; Note = $note; Stop = $stop }
}

# SPB-328: what the suite's scripts changed through the model service (lib/model-writes.mjs), a line of JSON each: { type; module; qname }
function Read-SuiteChanges([string]$file) { @(Get-Content -LiteralPath $file -Encoding UTF8 | Where-Object { $_.Trim() } | ForEach-Object { try { $_ | ConvertFrom-Json } catch {} } | Where-Object { $null -ne $_ }) }
# The words Studio Pro's question has for a type where they aren't the type's own ("Java action" for a JavaAction): its strings in 11.17.0
# (*DocumentType.cs), "Domain model of module" as seen, and the ones for security and settings as far as known. Another word counts as
# not the suite's: the question is then answered Cancel, never Save
$SuiteKinds = @{
  Queue = 'Task queue'; MenuDocument = 'Menu'; ImportedWebService = 'Consumed web service'; MessageDefinitionCollection = 'Message definitions'
  DocumentTemplate = 'Document template (Deprecated)'; MLMappingDocument = 'ML model mapping'; ViewEntitySourceDocument = 'OQL query'
  DomainModel = 'Domain model of module', 'Domain model'
  ModuleSecurity = 'Module security', 'Security of module', 'Security'; ModuleSettings = 'Module settings', 'Settings of module', 'Settings'
  NavigationDocument = 'Navigation'; ProjectSecurity = 'App security', 'Security'; ProjectSettings = 'App settings', 'Settings'
}
$SuiteNoName = @{ DomainModel = 'module'; ModuleSecurity = 'module'; ModuleSettings = 'module'; NavigationDocument = 'app'; ProjectSecurity = 'app'; ProjectSettings = 'app' }
function Test-SuiteKind([string]$shown, [string]$type) {
  $plain = { param($s) ($s -replace '[^\p{L}\p{Nd}]', '').ToLowerInvariant() }; $k = & $plain $shown
  [bool]($k -and $type -and $k -in @(@($type) + @($SuiteKinds[$type]) | Where-Object { $_ } | ForEach-Object { & $plain $_ }))
}
# Is a document one of those: as the question names it ("Microflow 'M.F'", "Domain model of module 'M'", "Navigation"), or -tab, as its tab does ("F [M]",
# "Domain Model [M]", "Navigation"). In the question the whole name counts, to the letter, and the kind; a tab shows no kind. A change noted
# without its name matches only where the type has none: one per module, or one per app
function Test-SuiteChanged($changes, [string]$shown, [switch]$tab) {
  $kind = $shown.Trim(); $in = ''; $full = ''
  if ($tab) { if ($shown -match '^\s*(.+?)\s*\[(.+)\]') { $kind = $Matches[1]; $in = $Matches[2].Trim(); $full = "$in.$kind" } }
  elseif ($shown -match "^\s*([^']*?)\s*'(.+)'\s*$") { $kind = $Matches[1]; $in = $full = $Matches[2] }
  foreach ($c in $changes) {
    if ($full -and $c.qname -and $(if ($tab) { $c.qname -eq $full } else { $c.qname -ceq $full -and (Test-SuiteKind $kind $c.type) })) { return $true }
    $of = $SuiteNoName["$($c.type)"]
    if ($of -and (Test-SuiteKind $kind $c.type) -and $(if ($of -eq 'app') { -not $in } else { $in -and $(if ($tab) { "$($c.module)" -eq $in } else { "$($c.module)" -ceq $in }) })) { return $true }
  }
  $false
}
# The names of Studio Pro's tabs, its panes' too; none when they didn't come within $ms (a big app, a busy machine). Read in one call,
# on a thread that is left behind then and doesn't keep this process going
function Get-OpenTabs($p, [int]$ms = 8000) {
  if (-not ('SuiteTabs' -as [type])) { Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase @'
using System; using System.Collections.Generic; using System.Threading; using System.Windows.Automation;
public static class SuiteTabs {
  public static string[] Of(IntPtr main, int ms) {
    string[] names = null;
    var t = new Thread(delegate() { try {
      var top = AutomationElement.FromHandle(main);   // before the request: one read under it can't be searched
      var c = new CacheRequest(); c.Add(AutomationElement.NameProperty); c.AutomationElementMode = AutomationElementMode.None;
      using (c.Activate()) { var l = new List<string>();
        foreach (AutomationElement e in top.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem))) l.Add(e.Cached.Name);
        names = l.ToArray(); } } catch { } });
    t.IsBackground = true; t.SetApartmentState(ApartmentState.MTA); t.Start(); t.Join(ms); return names;
  }
}
'@ }
  [SuiteTabs]::Of($p.MainWindowHandle, $ms)
}
# Is one of them open in a tab? Only then does Studio Pro take it for unsaved. A change noted without its name counts as open
function Test-SuiteTabOpen($p, $changes) {
  if (@($changes | Where-Object { -not $_.qname -and -not $_.module -and "$($_.type)" -notmatch '^(Navigation|Project)' }).Count) { return $true }
  $tabs = @(Get-OpenTabs $p | Where-Object { $_ })
  if (-not $tabs.Count) { return $true }   # its panes are tabs too, so none at all is no answer
  # a name Studio Pro shortened can't be told, so it counts as open
  [bool]@($tabs | Where-Object { $_ -match '\.\.\.|\u2026' -or (Test-SuiteChanged $changes $_ -tab) }).Count
}

# Mouse and focus, for the steps UI Automation patterns can't do (App Explorer rows, context menus). From the spike helpers.
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class BoxInput {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
  // the top-level window a real click at (x, y) would go to
  public static IntPtr RootAt(int x, int y) { POINT pt; pt.X = x; pt.Y = y; return GetAncestor(WindowFromPoint(pt), 2); }
  public static IntPtr RootOf(IntPtr h) { return GetAncestor(h, 2); }
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  public static void Click(int x, int y, bool right) { SetCursorPos(x, y); mouse_event(right ? 8u : 2u, 0, 0, 0, UIntPtr.Zero); mouse_event(right ? 16u : 4u, 0, 0, 0, UIntPtr.Zero); }
}
'@
[BoxInput]::SetProcessDPIAware() | Out-Null  # physical pixels
# The machine-wide input lock shared with studio-agentic: one agent at a time on the mouse and keyboard.
. (Join-Path $PSScriptRoot 'input-lock.ps1')
. (Join-Path $PSScriptRoot 'desktop-state.ps1')   # whether the session Studio Pro runs in has a desktop to drive
Assert-UiInputLock   # taken as this file loads, so a script that loads it has the lock before its first UI
                     # Automation call or click, and refuses while another agent holds it
# Brings Studio Pro to the front (an Alt tap lets a background process take focus, then Esc disarms the menu bar),
# and refuses to go on unless one of its windows is in front. Menus only show their items then.
# First of all it takes the input lock, or refuses while another agent holds it; every click and key in
# these scripts comes after an Assert-Front.
function Assert-Front($p) {
  Assert-UiInputLock
  Assert-DesktopUsable $p
  # a minimized window keeps its UI Automation tree, but nothing is drawn where it says, so clicks and hit tests land
  # elsewhere; bringing it forward doesn't un-minimize it, so restore it first
  if ([BoxInput]::IsIconic($p.MainWindowHandle)) { [BoxInput]::ShowWindow($p.MainWindowHandle, 9) | Out-Null; Start-Sleep -Milliseconds 800 }
  # the window in front from Windows, not UI Automation (uia.ps1 Get-ForegroundPid, SPB-118)
  $fg = Get-ForegroundPid
  if ($fg -ne $p.Id) {
    [BoxInput]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [BoxInput]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    [BoxInput]::SetForegroundWindow($p.MainWindowHandle) | Out-Null; Start-Sleep -Milliseconds 600
    $fg = Get-ForegroundPid
    if ($fg -ne $p.Id) { throw (Get-NotInFrontReason 'Studio Pro') }
    Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 200
  }
}
# The point a click on an element would use, or $null unless the element (or something inside it) is what's under it
# Every property is read with Read-Uia (SPB-118): a read Studio Pro doesn't answer is a named TimeoutException.
function Test-ClickPoint($p, $e) {
  $r = Read-Uia $e BoundingRectangle 'where the element to click is'
  if (-not $r -or $r.IsEmpty -or $r.Width -eq 0) { throw "'$(Read-Uia $e Name)' isn't on screen" }
  $x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)
  $at = Get-UiaAt $x $y; $want = Get-UiaId $e; $ok = $false
  for ($a = $at; $a -and $want; $a = Get-UiaParent $a) { if ((Get-UiaId $a) -eq $want) { $ok = $true; break } }
  # UI Automation's hit test can report an element that real input passes through (seen in testing: over the App Explorer it
  # returned one fixed element for every point, yet a plain click expanded the tree). Then ask Windows which top-level
  # window a click there would actually reach, and accept it when that's the target's own window. A dialog or popup
  # over the target is a different top-level window, so it still refuses. Inside that window it also refuses when the
  # point is outside any scrolling container of the target (a row scrolled out of its list; only those, since a tab's
  # own rectangle is just its header though its content sits under it) or inside one of Studio Pro's
  # inner windows the target isn't part of (they live in the main window, so Windows can't tell them apart).
  if (-not $ok) {
    $targetRoot = [IntPtr][int](Read-Uia $e NativeWindowHandle)
    for ($a = $e; $a -and $targetRoot -eq [IntPtr]::Zero; $a = Get-UiaParent $a) { $targetRoot = [IntPtr][int](Read-Uia $a NativeWindowHandle) }
    $ok = $targetRoot -ne [IntPtr]::Zero -and [BoxInput]::RootAt($x, $y) -eq [BoxInput]::RootOf($targetRoot)
    $mine = @{}
    for ($a = Get-UiaParent $e; $ok -and $a; $a = Get-UiaParent $a) {
      $mine["$(Get-UiaId $a)"] = $true
      $ar = Read-Uia $a BoundingRectangle
      if ((Read-Uia $a IsScrollPatternAvailable) -and $ar -and -not $ar.IsEmpty -and -not $ar.Contains($x, $y)) { $ok = $false }
    }
    if ($ok) {
      $top = $AE::FromHandle([BoxInput]::RootOf($targetRoot))
      $over = Find-Uia $top $Desc (Cond $AE::ControlTypeProperty $CT::Window) "Studio Pro's inner windows" { -not (Read-Uia $_ IsOffscreen) -and ($or = Read-Uia $_ BoundingRectangle) -and $or.Contains($x, $y) -and -not $mine["$(Get-UiaId $_)"] }
      if ($over) { $ok = $false }
    }
  }
  if ($ok) { ,@($x, $y) } else { $null }
}
# whose window lies over the point a click on $e would use, when it is another program's: " (another program's window: <name>
# (pid <n>))"; '' for one of Studio Pro's own, or when it can't be told
function Get-OverText($p, $e) {
  try {
    $r = Read-Uia $e BoundingRectangle
    $id = [UiaHung]::PidOf([int[]](42, [BoxInput]::RootAt([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)).ToInt32()))
    if ($id -and $id -ne $p.Id) { return " (another program's window: $((Get-Process -Id $id -ErrorAction Stop).ProcessName) (pid $id))" }
  } catch { }
  ''
}
# A click on an element, refused unless the element (or something inside it) is what's under that point
function Click-At($p, $e, [switch]$Right) {
  Assert-Front $p
  $pt = Test-ClickPoint $p $e
  if (-not $pt) { throw "Something else is over '$(Read-Uia $e Name)'$(Get-OverText $p $e); not clicking" }
  [BoxInput]::Click($pt[0], $pt[1], [bool]$Right)
}
