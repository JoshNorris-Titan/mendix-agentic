# Open one 11.12.6 app in Studio Pro on its own MCP port. Only 11.12.6 Studio Pros are closed;
# 11.17 (the V11.17 proof copy) is never touched. Usage: open-1112.ps1 -App tt|throwaway
param([ValidateSet('tt','throwaway')][string]$App = 'tt')
$apps = @{
  tt        = @{ mpr = 'C:\Users\Josh\Mendix\Titan Time\main\Titan Timee.mpr'; port = 7782 }
  throwaway = @{ mpr = 'C:\Users\josh52\Mendix\spb-throwaway\SPB Throwaway.mpr'; port = 7796 }
}
$a = $apps[$App]; $exe = 'C:\Program Files\Mendix\11.12.6\modeler\studiopro.exe'
$env:PATH = "C:\Program Files\nodejs;$env:PATH"
"$(Get-Date -f s) open-1112 $App"
$open = Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'" | ? { $_.ExecutablePath -like '*\11.12.6\*' }
if ($open | ? { $_.CommandLine -like "*$($a.mpr)*" }) { "already open"; exit 0 }
foreach ($p in $open) { (Get-Process -Id $p.ProcessId -EA SilentlyContinue).CloseMainWindow() | Out-Null }
for ($i = 0; $i -lt 60 -and (Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'" | ? { $_.ExecutablePath -like '*\11.12.6\*' }); $i++) { Start-Sleep 1 }
if (Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'" | ? { $_.ExecutablePath -like '*\11.12.6\*' }) { "another 11.12.6 Studio Pro did not close (unsaved work or a dialog?) - not opening $App"; exit 1 }
node --no-warnings "$HOME\sp1112-port.mjs" $a.port
Start-Process -FilePath $exe -ArgumentList "`"$($a.mpr)`""
$deadline = (Get-Date).AddMinutes(8); $ok = $false
do { Start-Sleep 5; $c = New-Object Net.Sockets.TcpClient; $ok = $c.ConnectAsync('127.0.0.1', $a.port).Wait(1500); $c.Dispose() } until ($ok -or (Get-Date) -gt $deadline)
"port $($a.port) listening: $ok"
