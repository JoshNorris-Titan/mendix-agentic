# SPB-301 probe: one step in the test app's Studio Pro. -Do look | go:<Module.Doc> | tab:<name like> | menu:<File item> | key:<SendKeys> | press:<button> | dump
param([string]$Mpr, [string]$Do)
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+\\Throwaway\.mpr$') { throw "not a test app" }
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a49de58d19d55d5f7\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
Add-Type -AssemblyName System.Windows.Forms
try {
  $p = Get-MprStudioPro $Mpr; $main = $AE::FromHandle($p.MainWindowHandle)
  function Tabs { @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::TabItem) 'tabs') }
  function TabText($t) { if ("$(Read-Uia $t Name)" -notlike '* `[*`]' ) { return '' }; $n = Read-Uia $t Name; return "[$n$(if (@(Find-Uia $t $Kids $Any 'tab').Count -gt 1) {'|FRONT'})]" }
  function OldTabText($t) { $n = Read-Uia $t Name; $x = @(Find-Uia $t $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'tab text' | ForEach-Object { Read-Uia $_ Name }) -join '/'; $s = try { $t.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected } catch { '?' }; "[$n|$x|$(Read-Uia $t AutomationId)|$(Read-Uia $t HelpText)$(if ($s -eq $true) {'|FRONT'})]" }
  function Look {
    "  tabs: $(@(Tabs | ForEach-Object { TabText $_ }) -join ' ')"
    $d = @(Get-Dialogs $p); foreach ($x in $d) { "  window: $(Read-Uia $x Name): $((Get-Message $x) -replace '\s+', ' ')" }
    if (-not $d) {
      $m = Find-TopMenu $main 'File'; $ec = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern); $ec.Expand(); Start-Sleep -Milliseconds 700
      "  File: $(@(Find-Uia $m $Desc $Any 'file items' { (Read-Uia $_ Name) -match '^_?(Save|Close)' -and (Read-Uia $_ ControlType) -eq $CT::MenuItem } | ForEach-Object { "$(Read-Uia $_ Name)=$(Read-Uia $_ IsEnabled)" }) -join ', ')"
      Close-Menu $ec
    }
  }
  $verb, $arg = $Do -split ':', 2
  switch ($verb) {
    'look' { Look }
    'shot' { Assert-Front $p; Add-Type -AssemblyName System.Drawing; $r = Read-Uia $main BoundingRectangle; $b = New-Object Drawing.Bitmap([int]$r.Width, [int]$r.Height); [Drawing.Graphics]::FromImage($b).CopyFromScreen([int]$r.X, [int]$r.Y, 0, 0, $b.Size); $b.Save((Join-Path $PSScriptRoot "$arg.png")); "  $arg.png" }
    'menus' { foreach ($n in 'File','Edit','View') { $m = Find-TopMenu $main $n; $ec = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern); $ec.Expand(); Start-Sleep -Milliseconds 700; "$n : $(@(Find-Uia $m $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'items' | ForEach-Object { "$(Read-Uia $_ Name)=$(Read-Uia $_ IsEnabled)" }) -join ', ')"; Close-Menu $ec } }
    'dump' { foreach ($e in @(Find-Uia $main $Desc $Any 'all')) { "$((Read-Uia $e ControlType).ProgrammaticName) | $(Read-Uia $e Name) | $(Read-Uia $e AutomationId) | $(Read-Uia $e ClassName) | $(Read-Uia $e IsOffscreen)" } }
    'go' {
      Assert-Front $p; [Windows.Forms.SendKeys]::SendWait('^g'); Start-Sleep 2
      "  dialogs after Ctrl+G: $(@(Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name }) -join ', ')"
      [Windows.Forms.SendKeys]::SendWait($arg); Start-Sleep 3; [Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 4; Look }
    'tab' { $t = Tabs | Where-Object { (TabText $_) -like "*$arg*" } | Select-Object -First 1; if (-not $t) { "  no tab $arg" } else { try { Click-At $p $t } catch { "  $($_.Exception.Message)" }; Start-Sleep 3; Look } }
    'menu' { try { Invoke-Menu $p 'File' $arg; "  pressed File > $arg" } catch { "  $($_.Exception.Message)" }; Start-Sleep 2; Look }
    'key' { Assert-Front $p; [Windows.Forms.SendKeys]::SendWait($arg); Start-Sleep 2; Look }
    'asks' {   # does a commit meet the question? Answered Cancel; whatever else opens is cancelled too
      Invoke-Menu $p 'Version Control' 'Commit*'
      $d = Wait-Dialog $p { (Read-Uia $_ Name) -in 'Commit', 'Error', 'Sign In', 'Warning', 'Question' } 60
      if (-not $d) { '  no window in 60 s'; return }
      if ((Read-Uia $d Name) -eq 'Question') { "  ASKED: $((Get-Message $d) -replace '\s+', ' ' -replace '.*continue\?')"; Press (Find-Button $d 'Cancel') 'Cancel'; Start-Sleep 2; return }
      "  NOT ASKED ($(Read-Uia $d Name))"; $r = Close-AfterSignIn $p -quiet 8; if ($r.Why) { "  $($r.Why)" } }
    'commitsave' {   # the same question answered Save and continue, and the commit window after it cancelled
      Invoke-Menu $p 'Version Control' 'Commit*'
      $d = Wait-Dialog $p { (Read-Uia $_ Name) -in 'Commit', 'Error', 'Sign In', 'Warning', 'Question' } 60
      "  $(Read-Uia $d Name): $((Get-Message $d) -replace '\s+', ' ')"
      if ((Read-Uia $d Name) -eq 'Question') { Press (Find-Button $d 'Save and continue') 'Save and continue'; Start-Sleep 3 }
      $r = Close-AfterSignIn $p -quiet 12; "  after: $($r.Why)"; Look }
    'commitlook' { Invoke-Menu $p 'Version Control' 'Commit*'
      $d = Wait-Dialog $p { (Read-Uia $_ Name) -in 'Commit', 'Error', 'Sign In', 'Warning', 'Question' } 60; "  first: $(Read-Uia $d Name): $((Get-Message $d) -replace '\s+', ' ')"
      if ((Read-Uia $d Name) -eq 'Warning') { Press (Find-Button $d 'No') 'No' } elseif ((Read-Uia $d Name) -eq 'Question') { Press (Find-Button $d 'Cancel') 'Cancel' } ; $r = Close-AfterSignIn $p; "  after: $($r.Why)" }
    'seq' {   # every window a commit shows, in order, for 45 s after the last: Cancel, or No for the errors Warning
      Invoke-Menu $p 'Version Control' 'Commit*'; $until = (Get-Date).AddSeconds(45); $t0 = Get-Date; $prev = ''
      while ((Get-Date) -lt $until) { $d = @(Get-Dialogs $p)[0]; if (-not $d) { $prev = ''; Start-Sleep -Milliseconds 300; continue }
        $n = Read-Uia $d Name; if ($n -ne $prev) { "  $([int]((Get-Date) - $t0).TotalSeconds)s $n`: $(if ($n -ne 'Commit') { (Get-Message $d) -replace '\s+', ' ' })"; $prev = $n }
        if ($n -notin 'Prepare commit') { $b = Find-Button $d $(if ($n -eq 'Warning') { 'No' } else { 'Cancel' }); if ($b) { try { Press $b 'x' } catch {} }; $until = (Get-Date).AddSeconds(20) }; Start-Sleep -Milliseconds 700 } }
    'settle' { foreach ($i in 1..8) { $d = @(Get-Dialogs $p)[0]; if (-not $d) { break }; $n = Read-Uia $d Name; $b = if ($n -eq 'Oops!') { 'Close' } elseif ($n -eq 'Warning') { 'No' } else { 'Cancel' }; "  settle: $n -> $b"; $b = Find-Button $d $b; if (-not $b) { break }; Press $b 'settle'; Start-Sleep 2 } }
    'press' { $d = @(Get-Dialogs $p)[0]; "  buttons: $(@(Find-Uia $d $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'buttons' | ForEach-Object { (Read-Uia $_ Name) + '/' + (@(Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::Text) 't' | ForEach-Object { Read-Uia $_ Name }) -join '') }) -join ', ')"; if ($arg -match 'Discard|^Do') { throw 'never' }; if ($arg) { Press (Find-Button $d $arg) $arg; Start-Sleep 2; Look } }
  }
} finally { Exit-UiInputLock }
