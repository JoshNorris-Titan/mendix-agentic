
# PROOF COPY ONLY (SPB-190): this Windows user has no saved sign-in for a local remote, so Studio Pro asks for one. A
# local folder needs none: the box is declined (Cancel, never filled in) and left out of what the scripts see.
function Get-DialogsShipped($p) {
  $main = $AE::FromHandle($p.MainWindowHandle)
  @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) "Studio Pro's windows" {
      (Read-Uia $_ NativeWindowHandle) -ne $p.MainWindowHandle -and ($dlgName = Read-Uia $_ Name) -and $dlgName -ne 'Notification Stack' }) +
    @(Find-Uia $main $Kids (Cond $AE::ControlTypeProperty $CT::Window) "the dialogs in Studio Pro's main window" {
      ($dlgName = Read-Uia $_ Name) -and $dlgName -ne 'Notification Stack' })
}
function Get-Dialogs($p) {
  @(Get-DialogsShipped $p | Where-Object { if ((Read-Uia $_ Name) -eq 'Sign In') { $c = Find-In $_ 'Cancel' $CT::Button; if ($c) { try { Press $c } catch {}; [Console]::Error.WriteLine('(proof copy: declined a Sign In box)') }; $false } else { $true } })
}
