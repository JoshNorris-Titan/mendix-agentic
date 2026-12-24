# SPB-294 (combine-short.test.mjs): sp-merge.ps1's real G and Server-State on real repositories under $Root. $Silent: the
# URL of a server that takes connections and never answers. Prints one JSON object: what Server-State said at each point.
param([Parameter(Mandatory)][string]$Scripts, [Parameter(Mandatory)][string]$Root, [Parameter(Mandatory)][string]$Silent)
$ErrorActionPreference = 'Stop'
$ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $Scripts 'sp-merge.ps1'), [ref]$null, [ref]$null)
$ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) | Where-Object Name -in 'G', 'Server-State' | ForEach-Object { . ([scriptblock]::Create($_.Extent.Text)) }
function X { $ErrorActionPreference = 'Continue'; & git -c user.name=t -c user.email=t@example.com @args 2>$null | Out-Null }
$bare = "$Root\server.git"; $checkout = "$Root\a b"; $b = "$Root\colleague"; $branch0 = 'main'; $r = [ordered]@{}
function Theirs { X -C $b pull -q --ff-only; X -C $b commit --allow-empty -qm theirs; X -C $b push -q origin main }
X init -q --bare -b main $bare; X clone -q $bare $checkout; X -C $checkout checkout -q -B main
X -C $checkout commit --allow-empty -qm one; X -C $checkout push -q -u origin main; X clone -q $bare $b
$r.level = Server-State
X -C $checkout commit --allow-empty -qm mine; $r.unpushed = Server-State
Theirs; $r.moved = Server-State
X -C $checkout fetch -q origin; X -C $checkout rebase -q origin/main; $r.rebased = Server-State
X -C $checkout push -q origin main; $r.pushed = Server-State
Theirs; $r.newerOnTop = Server-State
X -C $bare branch other; X -C $bare symbolic-ref HEAD refs/heads/other; X -C $bare branch -m main away; $r.gone = Server-State; X -C $bare branch -m away main
X -C $checkout checkout -q --detach; $r.detached = Server-State; X -C $checkout checkout -q main
X -C $checkout remote set-url origin "$Root\nope"; $r.unreachable = Server-State; X -C $checkout remote set-url origin $bare
# a checkout whose own refspecs bring Studio Pro's notes, forced: the look must not overwrite one not pushed yet
X -C $checkout notes --ref=mx_metadata add -m old HEAD; X -C $checkout push -q origin refs/notes/mx_metadata
X -C $checkout config --add remote.origin.fetch '+refs/notes/mx_metadata:refs/notes/mx_metadata'
X -C $checkout commit --allow-empty -qm mine2; X -C $checkout notes --ref=mx_metadata add -m meta HEAD
Theirs; $r.movedWithNotes = Server-State; $r.note = G notes --ref=mx_metadata show HEAD
X -C $checkout remote set-url origin $Silent
# the 60 s wait cut to 5 for the test
. ([scriptblock]::Create('function G {' + (Get-Command G).Definition.Replace('lowSpeedTime=60', 'lowSpeedTime=5') + '}'))
$t = [Diagnostics.Stopwatch]::StartNew(); $r.silent = Server-State; $r.silentMs = $t.ElapsedMilliseconds
$r | ConvertTo-Json -Compress
