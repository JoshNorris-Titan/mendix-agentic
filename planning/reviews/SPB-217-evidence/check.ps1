$list = @(
'throwaway|~/Mendix/spb-throwaway/SPB Throwaway.mpr',
'brookfield|C:/Users/Josh/code/JoshNorris-Titan/Brookfield/main/App.mpr',
'starter|C:/Users/Josh/Mendix/spb-starter/main/SPB Starter.mpr',
'starter-rehearsal|C:/Users/Josh/Mendix/spb-starter-rehearsal/main/SPB Starter.mpr',
'proof|C:/Users/Josh/Mendix/spb-agentic-proof/main/SPB Agentic Proof.mpr',
'brookfield-proof|C:/Users/Josh/Mendix/spb-139-proof/brookfield/main/App.mpr',
'tt-proof|C:/Users/Josh/Mendix/tt-proof/main/Titan Timee.mpr',
'ameristar-proof|C:/Users/Josh/Mendix/spb-015-proof/ameristar/App.mpr',
'ameristar-1115-proof|C:/Users/Josh/Mendix/spb-1115-proof/main/App.mpr',
'throwaway-1117|C:/Users/Josh/Mendix/spb-throwaway-1117/SPB Throwaway.mpr',
'ameristar-1115-vc|C:/Users/Josh/Mendix/spb-069-proof/ameristar/App.mpr',
'ameristar-1117|C:/Users/Josh/Mendix/spb-072-proof/ameristar/App.mpr',
'ameristar-1115-b|C:/Users/Josh/Mendix/spb-1115-proof-b/main/App.mpr',
'throwaway-1126-b|~/Mendix/spb-throwaway-b/SPB Throwaway.mpr'
)
foreach ($l in $list) { $k,$p = $l -split '\|',2; $p = $p -replace '^~', $env:USERPROFILE; $d = Split-Path $p -Parent
 "{0}`t mpr={1}`t dir={2}`t {3}" -f $k, (Test-Path -LiteralPath $p), (Test-Path -LiteralPath $d), $p }
