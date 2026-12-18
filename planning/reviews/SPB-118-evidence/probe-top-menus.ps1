# SPB-118 probe: Find-TopMenu against every top menu the suite's scripts use, on the Studio Pro that holds -Mpr's lock.
# Per menu: where Find-TopMenu finds it (a menu bar that is a child of the main window, or the whole-tree fallback),
# three timed lookups against the old whole-tree search and whether both give the same element; then the menu is
# opened through UI Automation (Expand, no key, no click), the items the scripts look for are checked by name, and the
# menu is closed again (Close-Menu). Nothing is pressed. Loads -Lib (a ui.ps1), which takes the input lock as it loads.
# Usage: powershell -NoProfile -File probe-top-menus.ps1 -Mpr <full .mpr path> -Lib <path to ui.ps1>
param([Parameter(Mandatory)][string]$Mpr, [Parameter(Mandatory)][string]$Lib)
$ErrorActionPreference = 'Stop'
. $Lib
try {
  $p = Get-MprStudioPro $Mpr
  "studio pro: pid $($p.Id) $($p.Path) $((Get-Item -LiteralPath $p.Path).VersionInfo.ProductVersion)"
  if ($p.Path -notlike '*\11.17.0\*') { throw "not the 11.17.0 Studio Pro: $($p.Path)" }
  $main = $AE::FromHandle($p.MainWindowHandle)
  $bars = @(Find-Uia $main $Kids (Cond $AE::ControlTypeProperty $CT::Menu) "the menus of Studio Pro's main window")
  "menus that are children of the main window: $($bars.Count) ($(@($bars | ForEach-Object { "'$(Read-Uia $_ Name)' id '$(Read-Uia $_ AutomationId)'" }) -join ', '))"
  # every top menu the scripts open, and the items they look for in it (Invoke-Menu / Open-Menu / Probe-Menu callers)
  $menus = [ordered]@{
    'File'            = @('Save All*')                                                                      # save-app.ps1, probe-background.ps1
    'Run'             = @('Run Locally*', 'Stop*')                                                          # run-app.ps1, probe-background.ps1
    'Version Control' = @('Commit*', 'Pull*', 'Merge Changes Here*', 'Revert a Commit*', 'Push (*')       # sp-commit.ps1, sp-merge.ps1
  }
  $ok = $true
  foreach ($menu in $menus.Keys) {
    "== $menu"
    $isMenu = Both (Cond $AE::NameProperty $menu) (Cond $AE::ControlTypeProperty $CT::MenuItem)
    $inBar = $null
    foreach ($b in $bars) { $hit = Find-Uia $b $Kids $isMenu "the $menu menu" -First; if ($hit) { $inBar = $b; break } }
    "found by: $(if ($inBar) { "the main window's menu bar '$(Read-Uia $inBar Name)' (not the whole-tree fallback)" } else { 'the whole-tree fallback only' })"
    if (-not $inBar) { $ok = $false }
    foreach ($round in 1..3) {
      $sw = [Diagnostics.Stopwatch]::StartNew()
      $old = Find-Uia $main $Desc $isMenu "the $menu menu (whole tree)" -First
      $tOld = $sw.ElapsedMilliseconds; $sw.Restart()
      $new = Find-TopMenu $main $menu
      $tNew = $sw.ElapsedMilliseconds
      $same = $old -and $new -and (($old.GetRuntimeId() -join '.') -eq ($new.GetRuntimeId() -join '.'))
      "round ${round}: whole-tree search $tOld ms (found: $([bool]$old)); Find-TopMenu $tNew ms (found: $([bool]$new)); same element: $same"
      if (-not $same) { $ok = $false }
    }
    $m = Find-TopMenu $main $menu
    $ec = $m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern)
    try {
      $ec.Expand()
      $until = (Get-Date).AddSeconds(5)
      do { Start-Sleep -Milliseconds 400; $items = @(Find-Uia $m $Desc $Any "$menu's items" { (Read-Uia $_ ControlType) -eq $CT::MenuItem }) } until ($items.Count -or (Get-Date) -gt $until)
      "items ($($items.Count)): $(@($items | ForEach-Object { "$(Read-Uia $_ Name)$(if (-not (Read-Uia $_ IsEnabled)) { ' [off]' })" }) -join ' | ')"
      foreach ($want in $menus[$menu]) {
        $i = $items | Where-Object { (Read-Uia $_ Name) -like $want } | Select-Object -First 1
        "  $want -> $(if ($i) { "'$(Read-Uia $i Name)' enabled=$(Read-Uia $i IsEnabled)" } else { 'MISSING' })"
        if (-not $i) { $ok = $false }
      }
    } catch { Close-Menu $ec $_; throw }
    Close-Menu $ec
    Start-Sleep -Milliseconds 500
    "closed again: $("$($ec.Current.ExpandCollapseState)")"
  }
  "RESULT: $(if ($ok) { 'every top menu found in the main window''s menu bar, same element as the whole-tree search, every item the scripts use listed' } else { 'NOT all as expected (see above)' })"
} finally { Exit-UiInputLock }
