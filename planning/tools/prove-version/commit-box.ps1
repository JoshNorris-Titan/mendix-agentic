# SPB-300: what holds a commit over the connection that got no answer: every window Studio Pro has open on this version's own test
# app, with its words and buttons, one line each. A question whether to go on (unsaved changes, errors) is answered Cancel or No, never
# yes, newest first; anything else is left.
#   powershell -File commit-box.ps1 -Mpr <...\throwaway-<version>\Throwaway.mpr>
param([Parameter(Mandatory)][string]$Mpr)
$ErrorActionPreference = 'Stop'
if ($Mpr -notmatch '\\throwaway-\d+\.\d+\.\d+(-[bc])?\\Throwaway\.mpr$') { [Console]::Error.WriteLine("REFUSED: $Mpr isn't a version's test app"); exit 2 }
. (Join-Path $PSScriptRoot '..\..\..\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1')
try {
  $p = Get-MprStudioPro $Mpr
  foreach ($try in 1..6) {
    $open = @(Get-Dialogs $p); if (-not $open.Count) { if ($try -eq 1) { 'no window is open' }; break }
    $did = $false
    foreach ($d in $open) {
      $name = Read-Uia $d Name; $text = (Get-Message $d) -replace '\s+', ' '
      $buttons = @(Find-Uia $d $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'the buttons of a dialog' | ForEach-Object { $b = $_; $n = Read-Uia $b Name; if (-not $n) { $n = @(Find-Uia $b $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'the text of a button' | ForEach-Object { Read-Uia $_ Name }) -join '' }; $n }) -join ' / '
      "$name`: '$text' [$buttons]"
      if ($text -match 'unsaved changes|contains errors|still want to commit') {
        foreach ($n in 'No', 'Cancel') { $b = Find-Button $d $n; if ($b) { try { Press $b $n; "  answered $n"; $did = $true } catch { "  $n could not be pressed: $($_.Exception.Message)" }; break } }
        if ($did) { break }
      } elseif ($text -match 'could not be sent to the remote repository') {   # only news: nothing hangs on it
        $b = Find-Button $d 'OK'; if (-not $b) { $b = Find-Button $d 'Close' }
        if ($b) { try { Press $b 'the box''s button'; '  answered by closing it'; $did = $true; break } catch { "  it could not be closed: $($_.Exception.Message)" } }
      }
    }
    if (-not $did) { break }
    Start-Sleep -Seconds 3
  }
} finally { Exit-UiInputLock }
