# Commit locally, one UI step at a time, with HEAD and the remote's branch read (git, read-only) after every step.
param([string]$Mpr, [string]$Message, [string]$Ui, [switch]$AndPush, [switch]$NoMessage)
. $Ui
try {
$p = Get-MprStudioPro $Mpr; $co = Split-Path -Parent $Mpr
$ErrorActionPreference = 'Continue'
$bare = (git -C $co remote get-url origin)
function L($m) { "{0:HH:mm:ss.fff}  {1}" -f (Get-Date), $m }
function S($after) { L "   state after [$after]: HEAD $((git -C $co rev-parse --short=10 HEAD)) | bare main $((git --git-dir=$bare rev-parse --short=10 refs/heads/main)) | origin/main $((git -C $co rev-parse --short=10 origin/main)) | windows: $((@(Get-Dialogs $p) | % { $_.Current.Name }) -join ', ')" }
L "Studio Pro pid $($p.Id), remote $bare, message '$Message'"; S 'start'
# this Windows user has no saved version-control sign-in: the box is cancelled (never filled in) and logged
function Cancel-SignIn { $s = Get-Dialogs $p | ? { $_.Current.Name -eq 'Sign In' } | select -First 1; if ($s) { Press (Find-In $s 'Cancel' $CT::Button); L 'Sign In box: pressed Cancel'; Start-Sleep -Milliseconds 700 } }
$d = Get-Dialogs $p | ? { $_.Current.Name -eq 'Commit' } | select -First 1
if ($d) { L 'the Commit window was already open' } else {
Invoke-Menu $p 'Version Control' 'Commit*'; L 'pressed Version Control > Commit'
$until = (Get-Date).AddSeconds(90)
do { Start-Sleep -Milliseconds 300; Cancel-SignIn; $d = Get-Dialogs $p | ? { $_.Current.Name -in 'Commit','Error','Warning' } | select -First 1 } until ($d -or (Get-Date) -gt $until) }
S 'Commit window open'
if ($d.Current.Name -ne 'Commit') { L "BOX $($d.Current.Name): $(Get-Message $d)"; exit 1 }
$e = Find-In $d 'Message' $CT::Edit
if (-not $e) { $es = @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Edit)) | ? { $_.Current.IsEnabled }); L "no edit named Message; $($es.Count) enabled edit(s)"; $e = $es[0] }
$vp = $e.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
L "message box id='$($e.Current.AutomationId)' was '$($vp.Current.Value)'"
if ($NoMessage) { L 'leaving the message as Studio Pro gave it' } else { Set-Text $e $Message }; L "message set, reads back '$($vp.Current.Value)'"; S 'message set'
foreach ($b in $d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button))) { $r = $b.Current.BoundingRectangle; L "   button name='$($b.Current.Name)' id='$($b.Current.AutomationId)' enabled=$($b.Current.IsEnabled) left=$($r.Left) right=$($r.Right) top=$($r.Top)" }
$main = Find-In $d 'Commit and Push' $CT::Button; if (-not $main) { $main = Find-In $d 'Commit and combine' $CT::Button }
$r = $main.Current.BoundingRectangle; L "main button: $($main.Current.Name)"
if ($AndPush) { Press $main; L "pressed $($main.Current.Name)" } else {
$arrow = @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { -not $_.Current.Name -and [math]::Abs($_.Current.BoundingRectangle.Top - $r.Top) -lt 4 -and [math]::Abs($_.Current.BoundingRectangle.Left - $r.Right) -lt 4 })[0]
Press $arrow; L 'pressed the arrow'
$item = $null; $until = (Get-Date).AddSeconds(10)
while (-not $item -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 300; $items = @($AE::RootElement.FindAll($Kids, (Cond $AE::ProcessIdProperty $p.Id)) | % { $_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)) }); $item = $items | ? { $_.Current.Name -eq 'Commit locally' } | select -First 1 }
S 'arrow pressed, menu open'
L "message box with the menu open: '$($vp.Current.Value)'; Commit locally enabled: $($item.Current.IsEnabled)"
if (-not $item) { L 'NO Commit locally'; exit 1 }
Press $item; L 'pressed Commit locally' }
$until = (Get-Date).AddMinutes(3)
do { Start-Sleep -Milliseconds 300; Cancel-SignIn; $all = @(Get-Dialogs $p | % { $_.Current.Name }); if ("$all" -ne $last) { $last = "$all"; S 'watching' } } until (('Commit' -notin $all -and 'Committing' -notin $all) -or (Get-Date) -gt $until)
S 'Commit window closed'; Start-Sleep -Seconds 10; S '10 s later'
L "commit: $(git -C $co log -1 --format='%h parent %p | %an | %s' )"
L "full message: [$((git -C $co log -1 --format=%B) -join '\n')]"
L "ahead/behind origin (asked of the bare): $((git -C $co rev-list --left-right --count HEAD...$(git --git-dir=$bare rev-parse refs/heads/main)))"
L "note: $((git -C $co notes --ref=mx_metadata show HEAD) -join '' )"
L "origin/main reflog top: $(git -C $co reflog show origin/main -1)"
L "bare has HEAD: $([bool]$(git --git-dir=$bare cat-file -t (git -C $co rev-parse HEAD) 2>$null))"
} finally { Exit-UiInputLock }
