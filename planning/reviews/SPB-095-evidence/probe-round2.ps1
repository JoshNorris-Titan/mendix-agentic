# SPB-095 round 2: the reviewer's probe-findui.ps1 / probe-exit-finally.ps1 cases, rewritten with the fixed patterns
# (Read-Uia in filters, Close-Menu, Test-StopEnabled's guarded finally). Fake elements only; no Studio Pro touched.
param([Parameter(Mandatory)][string]$Lib)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [Windows.Automation.AutomationElement]; $Desc = [Windows.Automation.TreeScope]::Descendants
$Kids = [Windows.Automation.TreeScope]::Children; $Any = [Windows.Automation.Condition]::TrueCondition
$CT = [Windows.Automation.ControlType]
function Cond($prop, $val) { New-Object Windows.Automation.PropertyCondition($prop, $val) }
function Both($a, $b) { New-Object Windows.Automation.AndCondition($a, $b) }
$src = Get-Content -LiteralPath $Lib -Raw
$start = $src.IndexOf('$UiaTries = '); $fn = $src.IndexOf('function Find-TopMenu'); $end = $src.IndexOf("`n}", $fn) + 2
. ([scriptblock]::Create($src.Substring($start, $end - $start)))
$UiaRetryMs = 10
Add-Type @'
using System; using System.Runtime.InteropServices;
public class FakeCur2 { public bool Throw; public string N;
  public string Name { get { if (Throw) throw new COMException("Operation timed out. (Exception from HRESULT: 0x80131505)", unchecked((int)0x80131505)); return N; } } }
public class FakeEl2 {
  public static int Calls, Collapses; public string Mode; public FakeCur2 Cur = new FakeCur2();
  public FakeCur2 Current { get { return Cur; } }
  public object GetCurrentPropertyValue(object p) { if (Cur.Throw) throw new COMException("Operation timed out. (Exception from HRESULT: 0x80131505)", unchecked((int)0x80131505)); return Cur.N; }
  public object[] FindAll(object scope, object cond) { Calls++;
    if (Mode == "t") throw new COMException("Operation timed out. (Exception from HRESULT: 0x80131505)", unchecked((int)0x80131505));
    var a = new FakeEl2(); a.Cur.N = "a"; var b = new FakeEl2(); b.Cur.N = "b";
    if (Mode == "propthrow") { a.Cur.Throw = true; }
    return new object[] { a, b }; }
  public void Collapse() { Collapses++; throw new COMException("Operation timed out. (Exception from HRESULT: 0x80131505)", unchecked((int)0x80131505)); }
}
'@
"lib: $Lib"
"-- 1. a property read that times out inside the filter, read with Read-Uia (EAP Stop)"
[FakeEl2]::Calls = 0; $el = New-Object FakeEl2; $el.Mode = 'propthrow'
try { $r = @(Find-Uia $el $Desc $Any 'x' { (Read-Uia $_ Name) -eq 'b' }); "returned $($r.Count) item(s), FindAll calls $([FakeEl2]::Calls)" }
catch { "threw $($_.Exception.GetType().FullName): $($_.Exception.Message); FindAll calls $([FakeEl2]::Calls); isTimeout $(Test-UiaTimeout $_)" }
"-- 1b. same with EAP Continue"
[FakeEl2]::Calls = 0
& { $ErrorActionPreference = 'Continue'
  try { $r = @(Find-Uia $el $Desc $Any 'x' { (Read-Uia $_ Name) -eq 'b' }); "returned $($r.Count) item(s), FindAll calls $([FakeEl2]::Calls)" }
  catch { "threw $($_.Exception.GetType().FullName); FindAll calls $([FakeEl2]::Calls)" } } 2>&1 | ForEach-Object { "$_" }
"-- 1c. run-app's dialog check shape: the filter inside Find-Uia with one try, caught by the wait loop as a timeout"
try { $w = @(Find-Uia $el $Kids $Any 'the dialogs' { ($n2 = Read-Uia $_ Name) -and $n2 -notin @('x') } -tries 1); "no throw; got $($w.Count)" }
catch { "threw $($_.Exception.GetType().FullName): $($_.Exception.Message) | isTimeout $(Test-UiaTimeout $_)" }
"-- 2. Open-Menu/Invoke-Menu shape: Find-Uia gives up, then the catch's Close-Menu (Collapse would time out too)"
[FakeEl2]::Collapses = 0; $m = New-Object FakeEl2; $m.Mode = 't'
try { try { $i = Find-Uia $m $Desc $Any 'Run > Stop' -First } catch { Close-Menu $m $_; throw } }
catch { "caller sees: $($_.Exception.GetType().FullName): $($_.Exception.Message) | Collapse calls $([FakeEl2]::Collapses)" }
"-- 2b. not-found path: Close-Menu on a Collapse that times out doesn't throw"
try { Close-Menu $m; "Close-Menu returned quietly; Collapse calls $([FakeEl2]::Collapses)" } catch { "threw: $($_.Exception.Message)" }
'-- 4. exit inside try / finally, as Test-StopEnabled: Fail after a timeout, finally guarded by $timedOut'
$probe = @'
$ErrorActionPreference = 'Stop'
function Fail([string]$msg) { Write-Output "FAILED: $msg"; exit 1 }
$pat = New-Object FakeEl2
function Close-Menu($pat) { try { $pat.Collapse() } catch { } }
try {
  function T { $timedOut = $false
    try { $timedOut = $true; Fail 'Studio Pro did not answer' } finally { if (-not $timedOut) { Close-Menu $pat } } }
  T
  'after T (should not print)'
} finally { "outer finally ran; Collapse calls $([FakeEl2]::Collapses)" }
'@
[FakeEl2]::Collapses = 0
$tmp = Join-Path $env:TEMP "spb095-exit-finally-$PID.ps1"; Set-Content -LiteralPath $tmp -Value $probe -Encoding UTF8
# the child needs the fake type too: load this script's C# again there
$cs = ([regex]::Match((Get-Content -LiteralPath $PSCommandPath -Raw), "(?s)Add-Type @'\r?\n(using System; using System.Runtime.InteropServices;.*?)\r?\n'@")).Groups[1].Value
Set-Content -LiteralPath $tmp -Encoding UTF8 -Value ("Add-Type @'`r`n$cs`r`n'@`r`n" + $probe)
powershell -NoProfile -ExecutionPolicy Bypass -File $tmp 2>&1 | ForEach-Object { "  $_" }
"  exit code $LASTEXITCODE"
Remove-Item -LiteralPath $tmp
