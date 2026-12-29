# Studio Pro's error box about its debugger (SPB-325): "An error occurred while communicating with the debugger. / Error message:
# An error occurred while processing the response from the Debugger.", titled Error, with Copy details, Details >> and Close. It can
# come up as the app stops (seen on 11.12.9, 11.17.0 and 11.18.0): the app had stopped all the same, but the box holds Studio Pro
# open. It asks nothing and Close is all it needs, so it is the one Error box that is closed. Every other one is left: a save that failed shows one too.
# Dot-source it after uia.ps1; functions only. run-app.ps1 and close-save.ps1 use it, holding the input lock.
$DebuggerBoxStays = "Studio Pro's error box about its debugger is still open: press Close on it there"
# By its title and its whole text: the first sentence, then at most its own "Error message:" and the words of its own buttons
function Test-DebuggerText([string]$title, [string]$text) {
  $title -eq 'Error' -and ($text -replace '\s+', ' ').Trim() -match '^An error occurred while communicating with the debugger\.( Error message: An error occurred while processing the response from the Debugger\.)?( _?(Copy details|Details >>|Close))*$'
}
# A look at a window of Studio Pro (one try). One that has other texts, or doesn't answer, isn't it
function Test-DebuggerBox($w) {
  try {
    if ((Read-Uia $w Name) -ne 'Error') { return $false }
    $t = @(Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'the texts of a dialog' -tries 1 -hungWaitSec $UiaTimeoutSec | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ }) | Select-Object -Unique
    Test-DebuggerText 'Error' ($t -join ' ')
  } catch { $false }
}
# Presses Close on such boxes; whether they are gone, waited for up to 10 s
function Close-DebuggerBox($boxes) {
  try {
    foreach ($w in @($boxes)) {
      # by its own name or, when it has none, by the text inside it
      $b = Find-Uia $w $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'the Close button of the debugger''s error box' -First -tries 1 -hungWaitSec $UiaTimeoutSec {
        (Read-Uia $_ Name) -eq 'Close' -or @(Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'the text of a button' { ((Read-Uia $_ Name) -replace '_', '') -eq 'Close' } -tries 1 -hungWaitSec $UiaTimeoutSec).Count }
      if ($b) { Invoke-Uia $b 'Close on the debugger''s error box' }
    }
  } catch { }   # what counts is whether they are gone
  for ($i = 0; $i -lt 20; $i++) {
    $left = try { @($boxes | Where-Object { Read-Uia $_ Name }).Count } catch { return $false }
    if (-not $left) { return $true }
    Start-Sleep -Milliseconds 500
  }
  $false
}
