param([int]$ProcId,[string]$Stop,[string]$ShotDir)
. (Join-Path $PSScriptRoot 'r258-windows.ps1') -ProcId $ProcId | Out-Null
$last='';$n=0
while(-not (Test-Path $Stop)){ try{$p=Get-Process -Id $ProcId -EA Stop}catch{break}; $now="main=$($p.MainWindowHandle)`n"+([W]::All($ProcId) -join "`n"); if($now -ne $last){ "[$((Get-Date).ToString('HH:mm:ss'))] $now"; $last=$now; $n++; if($n -lt 25){. (Join-Path $PSScriptRoot 'r258-windows.ps1') -ProcId $ProcId -Shot "$ShotDir\r258-poll-$n.png" | Out-Null} }; Start-Sleep -Milliseconds 700 }
