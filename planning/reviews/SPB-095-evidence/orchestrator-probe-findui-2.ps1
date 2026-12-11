# Review probe for SPB-095 follow-up (4b9f7d9): Read-Uia / Find-Uia -sort / Close-Menu / Open-Menu shape / $others 1 /
# Test-StopEnabled's $timedOut finally, all on fake elements. No Studio Pro or other process touched.
param([string]$Dir = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a2c44cbad13e3111c\plugins\mendix-agentic\skills\autonomous\scripts')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [Windows.Automation.AutomationElement]; $Desc = [Windows.Automation.TreeScope]::Descendants
$Kids = [Windows.Automation.TreeScope]::Children; $Any = [Windows.Automation.Condition]::TrueCondition
$CT = [Windows.Automation.ControlType]
function Cond($prop, $val) { New-Object Windows.Automation.PropertyCondition($prop, $val) }
function Both($a, $b) { New-Object Windows.Automation.AndCondition($a, $b) }
$src = Get-Content -LiteralPath (Join-Path $Dir 'ui.ps1') -Raw
$start = $src.IndexOf('$UiaTries = '); $fn = $src.IndexOf('function Find-TopMenu'); $end = $src.IndexOf("`n}", $fn) + 2
. ([scriptblock]::Create($src.Substring($start, $end - $start)))
$UiaRetryMs = 10

Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase @'
using System; using System.Runtime.InteropServices; using System.Windows.Automation;
public class F2 {
  public static int Calls, Reads, Collapses;
  public string N; public string Mode = "ok";  // ok | gone (element closed) | t (timeout)
  public F2[] Kids = new F2[0];
  public F2(string n) { N = n; }
  public static COMException T() { return new COMException("Operation timed out. (Exception from HRESULT: 0x80131505)", unchecked((int)0x80131505)); }
  public object GetCurrentPropertyValue(AutomationProperty p) { Reads++;
    if (Mode == "gone") throw new ElementNotAvailableException();
    if (Mode == "t") throw T();
    if (p == AutomationElement.NameProperty) return N;
    if (p == AutomationElement.ControlTypeProperty) return ControlType.Window;
    if (p == AutomationElement.NativeWindowHandleProperty) return 42;
    if (p == AutomationElement.IsEnabledProperty) return true;
    return AutomationElement.NotSupported; }
  public F2[] FindAll(object s, object c) { Calls++; return Kids; }
  public void Collapse() { Collapses++; }
}
'@
function Tree([string[]]$names) { $p = New-Object F2 'parent'; $p.Kids = @($names | ForEach-Object { New-Object F2 $_ }); $p }

"-- A. finding 1 retest: a Name read that times out inside a Read-Uia filter"
$t = Tree 'Run','Other'; $t.Kids[0].Mode = 't'
try { $r = Find-Uia $t $Desc $Any 'x' { (Read-Uia $_ Name) -eq 'Run' } -tries 1; "returned $(@($r).Count)" } catch { "threw $($_.Exception.GetType().Name): $($_.Exception.Message)" }

"-- B. NEW: a window that closes between FindAll and the read (ElementNotAvailableException), Get-Dialogs/`$isDialog shape"
$t = Tree 'Run Project','Information'; $t.Kids[0].Mode = 'gone'
$sp = [pscustomobject]@{ MainWindowHandle = 1 }; $expected = @('Run Project', 'Notification Stack', 'Progress')
$isDialog = { (Read-Uia $_ ControlType) -eq $CT::Window -and (Read-Uia $_ NativeWindowHandle) -ne $sp.MainWindowHandle -and
              ($dlgName = Read-Uia $_ Name) -and $dlgName -notin $expected }
try { $w = @(Find-Uia $t $Kids $Any "Studio Pro's windows" $isDialog -tries 1); "returned: $(($w | ForEach-Object { $_.N }) -join ', ')" }
catch { "threw $($_.Exception.GetType().FullName): $($_.Exception.Message); isTimeout $(Test-UiaTimeout $_)" }
"   the same with the old getter-style filter (before this commit):"
$w = @(Find-Uia $t $Kids $Any 'x' { $_.N -and $_.N -notin $expected }); "   returned: $(($w | ForEach-Object { $_.N }) -join ', ')"

"-- C. run-app wait-loop catch on that error: rethrown (script ends without FAILED:)?"
try { $w2 = try { Find-Uia $t $Kids $Any 'x' $isDialog -tries 1 } catch { if (-not (Test-UiaTimeout $_)) { throw }; 'skipped' }; "w2=$w2" } catch { "escapes the loop: $($_.Exception.GetType().Name)" }

"-- D. Read-Uia on a property the element doesn't support returns NotSupported (truthy?)"
$e = New-Object F2 'x'; $v = Read-Uia $e AutomationId; "value: $(if ($null -eq $v) {"null"} else {$v.GetType().FullName}); truthy: $([bool]$v); -eq 'x': $($v -eq 'x')"

"-- E. -sort with -First: Button-first order kept"
$t = Tree 'b1','b2'; $r = Find-Uia $t $Desc $Any 'x' -First -sort { if ((Read-Uia $_ Name) -eq 'b2') { 0 } else { 1 } }; "first: $($r.N)"

"-- F. finding 2 retest: Find-Uia gives up, Close-Menu skipped, caller sees Find-Uia's message"
$m = New-Object F2 'Run'; $m | Out-Null
$fakeMenu = [pscustomobject]@{}; $fakeMenu | Add-Member ScriptMethod FindAll { throw ([F2]::T()) }
try { try { Find-Uia $fakeMenu $Desc $Any 'Run > Stop' -First } catch { Close-Menu $m $_; throw } } catch { "caller sees: $($_.Exception.GetType().Name): $($_.Exception.Message); Collapses $([F2]::Collapses)" }

"-- G. findings 4: Test-StopEnabled shape, `$timedOut set in the catch of an assignment, Fail = exit inside try/finally"
$probe = @'
$ErrorActionPreference = 'Stop'
function Fail([string]$msg) { Write-Output "FAILED: $msg"; exit 1 }
function Close-Menu($p) { 'Close-Menu ran (would wait another timeout)' }
function T {
  $timedOut = $false
  try {
    $i = try { throw (New-Object TimeoutException('t')) } catch { $timedOut = $true; Fail 'Studio Pro did not answer' }
  } finally { if (-not $timedOut) { Close-Menu $null } else { 'finally: Close-Menu skipped' } }
}
T
'@
$f = Join-Path $PSScriptRoot 'probe-g-inner.ps1'; Set-Content -LiteralPath $f -Value $probe -Encoding UTF8
$o = & powershell -NoProfile -ExecutionPolicy Bypass -File $f; "   output: $($o -join ' / '); exit $LASTEXITCODE"
