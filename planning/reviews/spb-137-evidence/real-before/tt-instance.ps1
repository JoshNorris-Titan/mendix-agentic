#Requires -Version 5
<#
  tt-instance.ps1 -- provisioning and health for the Titan Time multi-instance setup.

  instances.json is the single source of truth. This script generates everything
  else from it, so adding an instance is one command rather than five hand-edited
  files (which is what produced the drift this replaces).

  VERBS
    list                     Show every instance, its port, branch and state.
    doctor                   Health check: port uniqueness, one-branch-per-instance,
                             marker/manifest agreement, Tier-A config drift, orphans.
    sync      [-Id <id>]      Copy Tier-A shared config into each checkout, and regenerate the
                             parent folder's agent config: .mcp.json (its mendix server points
                             at the 'main' instance) plus .claude\{skills,commands,agents}
                             junctions into that same instance, so a session opened at the
                             parent gets the same Studio Pro tools, skills, slash commands and
                             subagents a checkout session does. Tier B (branch-coupled) is NOT
                             copied anywhere -- the parent links to it rather than duplicating.
    launch    -Id <id>        Set the GLOBAL McpServerPort, start Studio Pro on that
                             checkout, confirm via its .mpr.lock which process owns it.
    new       -Id <id> -Branch <b>   Clone a new instance (git clone --local).
    retire    -Id <id>        Remove an instance after safety checks.
    migrate   -Id <id>        Move a checkout to its pendingPath under the parent.

  Everything that writes takes -WhatIf. Nothing destructive runs without checks.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [Parameter(Position = 0)]
    [ValidateSet('list', 'doctor', 'sync', 'launch', 'new', 'retire', 'migrate')]
    [string]$Verb = 'list',

    [string]$Id,
    [string]$Branch,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$ManifestPath = Join-Path $Here 'instances.json'
$SharedDir = Join-Path $Here 'shared'
$SettingsDb = Join-Path $env:LOCALAPPDATA 'Mendix\Settings.sqlite'
$StudioPro = 'C:\Program Files\Mendix\11.12.2\modeler\studiopro.exe'

# Tier A: identical in every checkout, safe to overwrite from shared/.
# Tier B (screenshot skills, lint-rules, tools/check_mirrors + docs/reference/
# mirrored-regions.json, commands/snippet.md) is BRANCH-COUPLED -- a pass skill
# refreshed against main describes widgets Release_2 does not have. Never synced.
$TierA = @(
    # CLAUDE.md / AGENTS.md are GITIGNORED, so a `git clone --local` does not bring them and a
    # new instance would otherwise start with NO operating manual and none of the golden rules.
    # They are generic operating rules, not branch-coupled widget descriptions, so Tier A.
    'CLAUDE.md',
    'AGENTS.md',
    '.claude\hooks\guard-git.py',
    '.claude\hooks\guard-exec.sh',
    '.claude\hooks\pre-write-checkpoint.sh',
    '.claude\hooks\post-write-remind.sh',
    '.claude\agents\model-code-reviewer.md',
    '.claude\agents\model-porter.md'
)

# Folders the PARENT gets as junctions into the resolved instance, so a session at the
# management home discovers the same skills, slash commands and subagents a checkout
# session does. NOT copied: skills/ and commands/ hold Tier-B branch-coupled material,
# and a second copy here is the drift the Tier-B comment above exists to prevent.
#
# lint-rules and tools are here because the linked skills and commands REACH FOR THEM by
# project-relative path -- /lint reads .claude/lint-rules/, e2e-autofix runs
# .claude/tools/e2e-local.sh. Linking the skills without these publishes broken ones.
$ParentLinked = @('skills', 'commands', 'agents', 'lint-rules', 'tools')

function Get-Manifest {
    if (-not (Test-Path -LiteralPath $ManifestPath)) { throw "No manifest at $ManifestPath" }
    Get-Content -LiteralPath $ManifestPath -Raw | ConvertFrom-Json
}

function Save-Manifest($m) {
    $m | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $ManifestPath -Encoding utf8
}

function Get-Instance($m, $id) {
    $i = $m.instances | Where-Object { $_.id -eq $id }
    if (-not $i) { throw "No instance '$id' in the manifest. Known: $($m.instances.id -join ', ')" }
    $i
}

# PS 5.1's `Set-Content -Encoding utf8` emits a UTF-8 BOM, and a BOM in front of `{` is not
# valid JSON to most parsers -- including the one that reads .mcp.json. Anything a non-
# PowerShell tool has to parse goes through here instead.
function Write-Utf8NoBom($path, $text) {
    [System.IO.File]::WriteAllText($path, $text, (New-Object System.Text.UTF8Encoding($false)))
}

# Which instance the PARENT folder's .mcp.json points its mendix server at. A session
# opened at the parent (C:\Users\Josh\Mendix\Titan Time) is not inside any checkout, so it
# would otherwise get no mendix tools at all. Prefer the instance literally called 'main',
# then the sole long-lived one, then the only one -- anything ambiguous returns $null and
# the parent file is left alone rather than guessed at.
function Get-ParentMcpInstance($m) {
    $all = @($m.instances)
    if (-not $all) { return $null }
    $byId = $all | Where-Object { $_.id -eq 'main' }
    if ($byId) { return $byId }
    $long = @($all | Where-Object { $_.role -eq 'long-lived' })
    if ($long.Count -eq 1) { return $long[0] }
    if ($all.Count -eq 1) { return $all[0] }
    $null
}

# The parent's .mcp.json is generated, exactly like each instance's. Hand-editing it is how
# the port drifts the next time an instance is renumbered.
function Write-ParentMcp($m) {
    $i = Get-ParentMcpInstance $m
    if (-not $i) {
        Write-Host "   !! parent .mcp.json: no unambiguous instance to point at -- left unchanged" -ForegroundColor Yellow
        return
    }
    $dst = Join-Path $Here '.mcp.json'
    $mcp = [ordered]@{ mcpServers = [ordered]@{
        atlassian = [ordered]@{ type = 'http'; url = 'https://mcp.atlassian.com/v1/mcp/authv2' }
        mendix    = [ordered]@{ type = 'http'; url = "http://localhost:$($i.port)/mcp" }
    } } | ConvertTo-Json -Depth 5
    if ($PSCmdlet.ShouldProcess($dst, "point parent mendix server at $($i.id) (port $($i.port))")) {
        Write-Utf8NoBom $dst $mcp
        Write-Host "   -> .mcp.json (parent) -> $($i.id) :$($i.port)"
    }
}

# Skills, slash commands and subagents are plain files Claude Code discovers under .claude/.
# Unlike the hooks there is no exec step to shim, so the parent must either COPY them -- a
# second, silently drifting copy of branch-coupled Tier-B config, exactly what the $TierA
# comment warns about -- or POINT at the real ones. It points: one directory junction per
# folder. Junctions need no admin rights and are transparent to every reader, so the files
# keep living in the checkout, in one copy.
function Write-ParentAgentConfig($m) {
    $i = Get-ParentMcpInstance $m
    if (-not $i) {
        Write-Host "   !! parent .claude links: no unambiguous instance to point at -- left unchanged" -ForegroundColor Yellow
        return
    }
    if (-not (Test-Path -LiteralPath $i.path)) {
        Write-Host "   !! parent .claude links: $($i.id) path is missing -- left unchanged" -ForegroundColor Yellow
        return
    }
    $base = Join-Path $Here '.claude'
    if (-not (Test-Path -LiteralPath $base)) {
        if ($PSCmdlet.ShouldProcess($base, 'create')) { New-Item -ItemType Directory -Force -Path $base | Out-Null }
    }
    foreach ($rel in $ParentLinked) {
        $src = Join-Path $i.path ".claude\$rel"
        $dst = Join-Path $base $rel
        if (-not (Test-Path -LiteralPath $src)) { continue }
        $existing = Get-Item -LiteralPath $dst -Force -ErrorAction SilentlyContinue
        if ($existing -and $existing.LinkType -ne 'Junction') {
            # A real folder here is someone's work, not drift. Never delete it to make room.
            Write-Host "   !! .claude\$rel is a REAL directory, not a junction -- NOT touched" -ForegroundColor Yellow
            Write-Host "      Move it aside by hand, then re-run sync." -ForegroundColor Yellow
            continue
        }
        if ($existing) {
            $cur = @($existing.Target)[0]
            if ($cur -and ($cur.TrimEnd('\') -ieq $src.TrimEnd('\'))) {
                Write-Host "   =  .claude\$rel -> $($i.id)"
                continue
            }
            if ($PSCmdlet.ShouldProcess($dst, "re-aim junction at $($i.id)")) {
                # [IO.Directory]::Delete(path, $false) removes the reparse point ONLY.
                # `Remove-Item -Recurse` on a junction can delete THROUGH it and take the
                # checkout's real skills with it -- never use it here.
                [System.IO.Directory]::Delete($dst, $false)
                New-Item -ItemType Junction -Path $dst -Target $src | Out-Null
                Write-Host "   -> .claude\$rel -> $($i.id) (re-aimed)"
            }
            continue
        }
        if ($PSCmdlet.ShouldProcess($dst, "junction -> $src")) {
            New-Item -ItemType Junction -Path $dst -Target $src | Out-Null
            Write-Host "   -> .claude\$rel -> $($i.id)"
        }
    }
}

function Get-MprPath($path) {
    $mpr = Get-ChildItem -LiteralPath $path -Filter '*.mpr' -File -ErrorAction SilentlyContinue |
           Select-Object -First 1
    if ($mpr) { $mpr.FullName } else { $null }
}

function Get-MarkerPath($path) { Join-Path $path 'theme\web\_instance-id.scss' }

function Read-Marker($path) {
    $mk = Get-MarkerPath $path
    if (-not (Test-Path -LiteralPath $mk)) { return $null }
    $line = (Get-Content -LiteralPath $mk | Where-Object { $_ -match 'instance:' } | Select-Object -First 1)
    if ($line -match 'instance:\s*(\S+)') { $Matches[1] } else { $null }
}

function Write-Marker($inst) {
    # The marker is the ONLY channel that proves which checkout an MCP server is
    # attached to: the server exposes no project identity, its file tools reach
    # only /jsactions, /theme and /pagegen, and Studio Pro logs no project path.
    # A leading-underscore SCSS partial is inert -- nothing imports it, so it is
    # never compiled.
    $mk = Get-MarkerPath $inst.path
    $dir = Split-Path -Parent $mk
    if (-not (Test-Path -LiteralPath $dir)) { return $false }
    $body = @(
        '// Instance marker -- generated by tt-instance.ps1. Do not edit by hand.',
        '// Read over MCP with read_file("/theme/web/_instance-id.scss") to prove',
        '// which checkout a Studio Pro MCP server is actually serving. Never try',
        '// to DISCOVER it with glob: /theme/web is a filtered listing that omits',
        '// this file, while read_file on a fixed path reads live from disk.',
        "// instance: $($inst.id)",
        "// branch:   $($inst.branch)",
        "// port:     $($inst.port)",
        "// path:     $($inst.path)"
    ) -join "`r`n"
    # UTF8 WITHOUT a BOM: PowerShell 5.1's -Encoding utf8 emits one, which would
    # lead the first line of every MCP read of this marker with a stray U+FEFF.
    [IO.File]::WriteAllText($mk, $body + "`r`n", (New-Object Text.UTF8Encoding $false))
    # Exclude via .git/info/exclude, NOT .gitignore: info/exclude is per-worktree
    # and uncommitted, so it needs no merge onto Release_2/Prod, and a tracked
    # marker would merge ACROSS branches and then lie about which instance it is.
    $ex = Join-Path $inst.path '.git\info\exclude'
    if (Test-Path -LiteralPath (Split-Path -Parent $ex)) {
        $line = 'theme/web/_instance-id.scss'
        $cur = if (Test-Path -LiteralPath $ex) { Get-Content -LiteralPath $ex } else { @() }
        if ($cur -notcontains $line) { Add-Content -LiteralPath $ex -Value $line }
    }
    $true
}

function Test-StudioProRunning {
    [bool](Get-Process studiopro -ErrorAction SilentlyContinue)
}

function Get-LockOwner($path) {
    # G1 (fixed 2026-09-15). Studio Pro's `<project>.mpr.lock` is a HIDDEN file. The old body
    # enumerated it with Get-ChildItem and NO -Force, which cannot see a hidden file, so this
    # function returned $null while the lock existed and named the correct PID. Consequences,
    # all of them silent:
    #   * `launch` printed "Timed out waiting for the lock. Check Studio Pro opened the right
    #     project." on EVERY launch in this project's history -- a message that asserts Studio
    #     Pro opened the WRONG project, which would be dangerous to believe;
    #   * `launch`'s "already open" guard never fired, so it would start a second Studio Pro on
    #     a checkout that was already held;
    #   * `retire` and `migrate` believed an open checkout was closed.
    # Get-Content on the explicit path reads a hidden file fine, so read the path first and keep
    # a -Force enumeration as the fallback for a checkout whose .mpr has been renamed.
    $lockPath = $null
    $mpr = Get-MprPath $path
    if ($mpr -and (Test-Path -LiteralPath "$mpr.lock")) { $lockPath = "$mpr.lock" }
    if (-not $lockPath) {
        $lock = Get-ChildItem -LiteralPath $path -Filter '*.mpr*.lock' -File -Force -ErrorAction SilentlyContinue |
                Select-Object -First 1
        if ($lock) { $lockPath = $lock.FullName }
    }
    if (-not $lockPath) { return $null }
    try { (Get-Content -LiteralPath $lockPath -Raw | ConvertFrom-Json).ProcessId }
    catch { return $null }
}

function Get-CurrentPort {
    if (-not (Test-Path -LiteralPath $SettingsDb)) { return $null }
    $raw = [IO.File]::ReadAllText($SettingsDb, [Text.Encoding]::GetEncoding('latin1'))
    $m = [regex]::Matches($raw, '"McpServerPort":(\d+)')
    if ($m.Count -gt 0) { [int]$m[$m.Count - 1].Groups[1].Value } else { $null }
}

# ---------------------------------------------------------------- list -------
function Invoke-List {
    $m = Get-Manifest
    $rows = foreach ($i in $m.instances) {
        $exists = Test-Path -LiteralPath $i.path
        $head = if ($exists) { (& git -C $i.path rev-parse --abbrev-ref HEAD 2>$null) } else { $null }
        [pscustomobject]@{
            Id      = $i.id
            Port    = $i.port
            Branch  = $i.branch
            OnDisk  = if ($exists) { 'yes' } else { 'MISSING' }
            Checked = if ($head) { $head } else { '-' }
            Marker  = if ($exists) { (Read-Marker $i.path) } else { '-' }
            Path    = $i.path
        }
    }
    $rows | Format-Table -AutoSize
    $p = Get-CurrentPort
    Write-Host ("Global McpServerPort right now: {0}   Studio Pro running: {1}" -f
                $(if ($p) { $p } else { '?' }), $(if (Test-StudioProRunning) { 'yes' } else { 'no' }))
}

# -------------------------------------------------------------- doctor -------
function Invoke-Doctor {
    $m = Get-Manifest
    $problems = 0
    function Fail($msg) { Write-Host "  FAIL  $msg" -ForegroundColor Red; $script:problems++ }
    function Ok($msg) { Write-Host "  ok    $msg" }
    $script:problems = 0

    Write-Host "`n== ports ==".ToUpper()
    $dupes = $m.instances | Group-Object port | Where-Object Count -gt 1
    if ($dupes) { Fail "port collision: $($dupes.Name -join ', ')" } else { Ok 'every instance has a unique port' }
    # The MCP port preference is ONE GLOBAL value per Studio Pro version, so it is shared with
    # the OTHER Mendix app on this machine (Demo App, 7785-7786). Those ports are listed in
    # instances.json -> _reservedPorts and must never be handed to a Titan Time instance.
    $reserved = @(); if ($m.PSObject.Properties.Name -contains '_reservedPorts') { $reserved = @($m._reservedPorts) }
    $clash = @($m.instances | Where-Object { $reserved -contains $_.port })
    if ($clash) { Fail "uses a port reserved for another app on this machine: $($clash.id -join ', ')" }
    elseif ($reserved.Count) { Ok "no instance uses a reserved port ($($reserved -join ', ') -- the Demo App's)" }

    Write-Host "`n== branches =="
    $bd = $m.instances | Group-Object branch | Where-Object Count -gt 1
    if ($bd) {
        # Deliberate when created with 'new -Force' (N agents, one writer). Reported
        # as a note, not a FAIL: a doctor that is permanently red stops being read.
        Write-Host "  note  multiple checkouts of: $($bd.Name -join ', ') -- only ONE may author model changes" -ForegroundColor Yellow
    } else { Ok 'one branch per instance' }

    Write-Host "`n== checkouts =="
    foreach ($i in $m.instances) {
        if (-not (Test-Path -LiteralPath $i.path)) { Fail "$($i.id): path missing -- $($i.path)"; continue }
        if (-not (Get-MprPath $i.path)) { Fail "$($i.id): no *.mpr -- not a Mendix checkout"; continue }
        $head = & git -C $i.path rev-parse --abbrev-ref HEAD 2>$null
        if ($head -and $head -ne $i.branch) {
            Fail "$($i.id): manifest says branch '$($i.branch)' but checkout is on '$head'"
        } else { Ok "$($i.id): on $head" }
        if ($i.PSObject.Properties.Name -contains 'pendingPath' -and $i.pendingPath) {
            Write-Host "  note  $($i.id): not yet migrated -> $($i.pendingPath)" -ForegroundColor Yellow
        }
    }

    Write-Host "`n== .mcp.json port matches manifest =="
    foreach ($i in $m.instances) {
        $f = Join-Path $i.path '.mcp.json'
        if (-not (Test-Path -LiteralPath $f)) { Fail "$($i.id): no .mcp.json"; continue }
        $txt = Get-Content -LiteralPath $f -Raw
        if ($txt -match 'localhost:(\d+)') {
            if ([int]$Matches[1] -eq $i.port) { Ok "$($i.id): .mcp.json -> $($i.port)" }
            else { Fail "$($i.id): .mcp.json says $($Matches[1]), manifest says $($i.port)" }
        } else { Fail "$($i.id): no localhost port in .mcp.json" }
    }

    Write-Host "`n== parent .mcp.json =="
    $pi = Get-ParentMcpInstance $m
    $pf = Join-Path $Here '.mcp.json'
    if (-not $pi) { Write-Host "  note  no unambiguous instance for the parent to point at" -ForegroundColor Yellow }
    elseif (-not (Test-Path -LiteralPath $pf)) { Fail "parent: no .mcp.json -- run 'sync'; a session at the parent gets no mendix tools" }
    else {
        $ptxt = Get-Content -LiteralPath $pf -Raw
        if ($ptxt -match 'localhost:(\d+)') {
            if ([int]$Matches[1] -eq $pi.port) { Ok "parent: .mcp.json -> $($pi.id) :$($pi.port)" }
            else { Fail "parent: .mcp.json says $($Matches[1]), $($pi.id) is on $($pi.port) -- run 'sync'" }
        } else { Fail "parent: no mendix server in .mcp.json -- run 'sync'" }
    }

    Write-Host "`n== parent .claude links =="
    if (-not $pi) { Write-Host "  note  no unambiguous instance for the parent to link to" -ForegroundColor Yellow }
    else {
        foreach ($rel in $ParentLinked) {
            $src = Join-Path $pi.path ".claude\$rel"
            $dst = Join-Path $Here ".claude\$rel"
            if (-not (Test-Path -LiteralPath $src)) { continue }
            $it = Get-Item -LiteralPath $dst -Force -ErrorAction SilentlyContinue
            if (-not $it) { Fail "parent: .claude\$rel missing -- run 'sync'; a session here sees none of these" }
            elseif ($it.LinkType -ne 'Junction') { Fail "parent: .claude\$rel is a real directory -- a second copy that nothing resyncs" }
            elseif (-not (Test-Path -LiteralPath $dst)) { Fail "parent: .claude\$rel is a DANGLING junction -- run 'sync'" }
            else {
                $cur = @($it.Target)[0]
                if ($cur -and ($cur.TrimEnd('\') -ieq $src.TrimEnd('\'))) { Ok "parent: .claude\$rel -> $($pi.id)" }
                else { Fail "parent: .claude\$rel points at '$cur', expected '$src' -- run 'sync'" }
            }
        }
    }

    Write-Host "`n== instance marker =="
    foreach ($i in $m.instances) {
        if (-not (Test-Path -LiteralPath $i.path)) { continue }
        $mk = Read-Marker $i.path
        if (-not $mk) { Fail "$($i.id): no marker -- run 'sync'; nothing can prove which checkout its MCP server serves" }
        elseif ($mk -ne $i.id) { Fail "$($i.id): marker says '$mk' -- a marker that lies is worse than none" }
        else { Ok "$($i.id): marker agrees" }
    }

    Write-Host "`n== Tier-A config drift =="
    foreach ($i in $m.instances) {
        if (-not (Test-Path -LiteralPath $i.path)) { continue }
        $drift = @()
        foreach ($rel in $TierA) {
            $src = Join-Path $SharedDir $rel
            $dst = Join-Path $i.path $rel
            if (-not (Test-Path -LiteralPath $src)) { continue }
            if (-not (Test-Path -LiteralPath $dst)) { $drift += "$rel (missing)"; continue }
            $a = (Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash
            $b = (Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash
            if ($a -ne $b) { $drift += $rel }
        }
        if ($drift.Count) { Fail "$($i.id): $($drift.Count) Tier-A file(s) differ -- $($drift -join ', ')" }
        else { Ok "$($i.id): Tier-A current" }
    }

    Write-Host "`n== orphan checkouts (on disk, not in manifest) =="
    # Only THIS app's territory: everything under the parent, plus any leftover
    # "Titan Time-*" sibling from before the migration. The other Mendix apps in
    # C:\Users\Josh\Mendix (Purchasing, DataConnect, WebCoQuote, ...) are not
    # instances of this one and must not be reported as orphans.
    # A RETIRED instance (instances.json -> _retired) whose folder is still on disk is expected,
    # not an orphan: it is reported as a note until someone deletes the folder by hand. Anything
    # else with a .mpr under the parent is still a FAIL.
    $known = @($m.instances.path)
    $retired = @(); if ($m.PSObject.Properties.Name -contains '_retired') { $retired = @($m._retired.path) }
    $found = @()
    Get-ChildItem -LiteralPath $Here -Directory -ErrorAction SilentlyContinue | ForEach-Object {
        if ((Get-MprPath $_.FullName) -and ($known -notcontains $_.FullName)) { $found += $_.FullName }
    }
    Get-ChildItem -LiteralPath 'C:\Users\Josh\Mendix' -Directory -Filter 'Titan Time-*' -ErrorAction SilentlyContinue |
        ForEach-Object {
            if ((Get-MprPath $_.FullName) -and ($known -notcontains $_.FullName)) { $found += $_.FullName }
        }
    $pending = @($found | Where-Object { $retired -contains $_ })
    $orphans = @($found | Where-Object { $retired -notcontains $_ })
    foreach ($p in $pending) {
        $r = $m._retired | Where-Object { $_.path -eq $p } | Select-Object -First 1
        Write-Host "  note  retired '$($r.id)' still on disk, pending deletion -- $p" -ForegroundColor Yellow
    }
    if ($orphans.Count) { foreach ($f in $orphans) { Fail "orphan Mendix checkout not in manifest: $f" } }
    elseif ($pending.Count) { Ok "no orphans (the $($pending.Count) retired checkout(s) above are expected until deleted)" }
    else { Ok 'none' }

    Write-Host "`n== e2e =="
    $e2e = Join-Path $Here 'tests'
    if (Test-Path -LiteralPath $e2e) {
        $br = & git -C $e2e rev-parse --abbrev-ref HEAD 2>$null
        $dirty = (& git -C $e2e status --short 2>$null | Measure-Object).Count
        Write-Host "  note  tests/ on '$br', $dirty uncommitted path(s)" -ForegroundColor Yellow
    } else { Write-Host "  note  no shared tests/ at the parent yet (still under main)" -ForegroundColor Yellow }

    Write-Host ""
    if ($script:problems) { Write-Host "$($script:problems) problem(s)." -ForegroundColor Red }
    else { Write-Host "All checks passed." -ForegroundColor Green }
    $script:problems
}

# ---------------------------------------------------------------- sync -------
function Invoke-Sync {
    $m = Get-Manifest
    $targets = if ($Id) { @(Get-Instance $m $Id) } else { $m.instances }
    foreach ($i in $targets) {
        if (-not (Test-Path -LiteralPath $i.path)) { Write-Host "$($i.id): path missing, skipped"; continue }
        Write-Host "== $($i.id)"
        foreach ($rel in $TierA) {
            $src = Join-Path $SharedDir $rel
            if (-not (Test-Path -LiteralPath $src)) { continue }
            $dst = Join-Path $i.path $rel
            $dir = Split-Path -Parent $dst
            if (-not (Test-Path -LiteralPath $dir)) {
                if ($PSCmdlet.ShouldProcess($dir, 'create')) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
            }
            $same = (Test-Path -LiteralPath $dst) -and
                    ((Get-FileHash -LiteralPath $src).Hash -eq (Get-FileHash -LiteralPath $dst).Hash)
            if ($same) { Write-Host "   =  $rel" }
            elseif ($PSCmdlet.ShouldProcess($dst, 'copy Tier-A file')) {
                Copy-Item -LiteralPath $src -Destination $dst -Force
                Write-Host "   -> $rel"
            }
        }
        if ($PSCmdlet.ShouldProcess($i.path, 'write instance marker')) {
            if (Write-Marker $i) { Write-Host "   -> theme/web/_instance-id.scss (+ .git/info/exclude)" }
            else { Write-Host "   !! no theme/web/ -- marker not written" }
        }
    }

    Write-Host "== parent"
    Write-ParentMcp $m
    Write-ParentAgentConfig $m
}

# -------------------------------------------------------------- launch -------
function Invoke-Launch {
    if (-not $Id) { throw 'launch needs -Id' }
    $m = Get-Manifest
    $i = Get-Instance $m $Id
    if (-not (Test-Path -LiteralPath $i.path)) { throw "$($i.id): path missing" }
    $mpr = Get-MprPath $i.path
    if (-not $mpr) { throw "$($i.id): no *.mpr found" }

    $owner = Get-LockOwner $i.path
    if ($owner -and (Get-Process -Id $owner -ErrorAction SilentlyContinue)) {
        Write-Host "$($i.id) is already open in Studio Pro (pid $owner)." -ForegroundColor Yellow
        return
    }

    # The port preference is ONE GLOBAL value shared by every Studio Pro of this
    # version, and a running instance can flush its settings back over it. So set
    # it immediately before each launch and never assume it stays.
    $cur = Get-CurrentPort
    Write-Host "Global McpServerPort is currently $cur; this instance wants $($i.port)."
    if ($cur -ne $i.port) {
        Write-Host "  Set it in Studio Pro: Preferences -> AI -> MCP Server -> port $($i.port)." -ForegroundColor Yellow
        Write-Host "  (Writing Settings.sqlite directly is not safe while any Studio Pro is open:" -ForegroundColor Yellow
        Write-Host "   it is a single JSON blob per version, so the last writer wins the WHOLE document.)" -ForegroundColor Yellow
    }
    if (-not $PSCmdlet.ShouldProcess($mpr, 'launch Studio Pro')) { return }
    if (-not (Test-Path -LiteralPath $StudioPro)) { throw "Studio Pro not found at $StudioPro" }

    $proc = Start-Process -FilePath $StudioPro -ArgumentList "`"$mpr`"" -PassThru
    Write-Host "Launched pid $($proc.Id); waiting for it to claim the checkout..."
    # The .mpr.lock names the owning ProcessId -- a direct, port-free proof that
    # THIS process opened THIS checkout. Studio Pro's log cannot do this: it is one
    # file per version shared by every instance, with no discriminator on the line.
    for ($n = 0; $n -lt 60; $n++) {
        Start-Sleep -Seconds 2
        $owner = Get-LockOwner $i.path
        if ($owner -eq $proc.Id) {
            Write-Host "Confirmed: pid $($proc.Id) owns $($i.id)." -ForegroundColor Green
            Write-Host "Verify the MCP binding from a session with: read_file('/theme/web/_instance-id.scss')"
            return
        }
    }
    # A timeout here is now a REAL one. Before the G1 fix in Get-LockOwner this line printed on
    # every launch, including every successful one, so do not read it as historical noise.
    Write-Host "Timed out after 120 s: $($i.id)'s .mpr.lock never named pid $($proc.Id)." -ForegroundColor Yellow
    Write-Host "  Studio Pro may still be on a splash/upgrade dialog, may have opened a different" -ForegroundColor Yellow
    Write-Host "  project, or may have exited. Run '.\tt-instance.ps1 list' to see what holds the" -ForegroundColor Yellow
    Write-Host "  checkout, and check the lock by hand: Get-Content `"$mpr.lock`"" -ForegroundColor Yellow
}

# ----------------------------------------------------------------- new -------
function Invoke-New {
    if (-not $Id -or -not $Branch) { throw 'new needs -Id and -Branch' }
    $m = Get-Manifest
    if ($m.instances | Where-Object { $_.id -eq $Id }) { throw "instance '$Id' already exists" }
    # One branch per instance is the DEFAULT because two checkouts of one branch
    # converge on a binary .mpr merge -- the model file cannot be text-merged.
    # -Force allows it deliberately, for the "N agents, one writer" layout: only
    # ONE same-branch instance may author model changes; the rest stay read-only
    # (verification, mxcli reads, docs, investigation).
    $sameBranch = @($m.instances | Where-Object { $_.branch -eq $Branch })
    if ($sameBranch -and -not $Force) {
        throw "branch '$Branch' is already checked out by instance '$($sameBranch[0].id)'. Two checkouts of one branch means a binary .mpr merge. Re-run with -Force if only ONE of them will author model changes."
    }
    if ($sameBranch) {
        Write-Host "  NOTE: '$Branch' is also checked out by '$($sameBranch.id -join ', ')'. Only ONE may author model changes." -ForegroundColor Yellow
    }
    # Skip: ports in use by an instance; ports reserved for the OTHER app on this machine (the
    # Demo App -- one global MCP port preference is shared across apps, not just instances); and
    # a retired instance's port while its folder is still on disk, so a new checkout cannot be
    # handed the port a leftover .mcp.json still names.
    $used = @($m.instances.port)
    if ($m.PSObject.Properties.Name -contains '_reservedPorts') { $used += @($m._reservedPorts) }
    if ($m.PSObject.Properties.Name -contains '_retired') {
        foreach ($r in @($m._retired)) { if ($r.path -and (Test-Path -LiteralPath $r.path)) { $used += $r.port } }
    }
    $port = 7782; while ($used -contains $port) { $port++ }
    $src = ($m.instances | Where-Object { Test-Path -LiteralPath $_.path } | Select-Object -First 1).path
    if (-not $src) { throw 'no existing checkout to clone from' }
    $dst = Join-Path $Here $Id

    Write-Host "new instance '$Id'  branch=$Branch  port=$port"
    Write-Host "  clone --local from $src -> $dst"
    if (-not $PSCmdlet.ShouldProcess($dst, 'git clone --local')) { return }

    # --local hardlinks .git/objects on the same volume: ~200MB saved per instance,
    # and unlike a worktree each clone keeps its OWN gc counter and refs. Studio Pro
    # polls `git status` every second and `fetch` every ~3 min per instance, and
    # mendix.commits-since-gc is --local, so worktrees would have N instances racing
    # one auto-gc over a shared object store.
    # PS 5.1 wraps ANY native command's stderr in an ErrorRecord, and
    # $ErrorActionPreference='Stop' promotes that to a terminating error. git
    # writes ordinary progress to stderr on SUCCESS -- 'Already on <branch>',
    # 'Switched to branch', clone's 'Updating files' -- so with the preference at
    # Stop this function aborted after the clone, leaving a checkout with no
    # .mcp.json, no marker and no manifest entry. Judge git by $LASTEXITCODE only.
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        # A fresh clone does NOT inherit the source repo's LOCAL config, and Git for
        # Windows ships core.autocrlf=true at SYSTEM level, while this repo sets False.
        # Inheriting true rewrites line endings during the clone's own checkout, so the
        # value has to be set with -c (before that checkout), not configured afterwards.
        $srcCrlf = & git -C $src config --get core.autocrlf
        if (-not $srcCrlf) { $srcCrlf = 'false' }
        & git -c "core.autocrlf=$srcCrlf" clone --local $src $dst
        if ($LASTEXITCODE -ne 0) { throw 'clone failed' }
        & git -C $dst config core.autocrlf $srcCrlf
        $originUrl = & git -C $src remote get-url origin
        & git -C $dst remote set-url origin $originUrl
        if ($LASTEXITCODE -ne 0) { throw 'remote set-url failed' }
        & git -C $dst fetch origin --prune
        if ($LASTEXITCODE -ne 0) { throw 'fetch failed' }
        & git -C $dst switch $Branch
        if ($LASTEXITCODE -ne 0) {
            & git -C $dst switch -c $Branch
            if ($LASTEXITCODE -ne 0) { throw "could not check out branch '$Branch'" }
        }
    }
    finally { $ErrorActionPreference = $prevEap }

    $mcp = @{ mcpServers = @{
        atlassian = @{ type = 'http'; url = 'https://mcp.atlassian.com/v1/mcp/authv2' }
        mendix    = @{ type = 'http'; url = "http://localhost:$port/mcp" }
    } } | ConvertTo-Json -Depth 5
    Write-Utf8NoBom (Join-Path $dst '.mcp.json') $mcp

    $new = [pscustomobject]@{ id = $Id; branch = $Branch; path = $dst; port = $port; role = 'ephemeral' }
    $m.instances = @($m.instances) + $new
    Save-Manifest $m
    Write-Marker $new | Out-Null
    Invoke-Sync
    Write-Host "Done. Launch it with: .\tt-instance.ps1 launch -Id $Id" -ForegroundColor Green
}

# -------------------------------------------------------------- retire -------
function Invoke-Retire {
    if (-not $Id) { throw 'retire needs -Id' }
    $m = Get-Manifest
    $i = Get-Instance $m $Id
    if ($i.role -eq 'long-lived' -and -not $Force) {
        throw "'$Id' is long-lived. Re-run with -Force if you really mean it."
    }
    if (Test-Path -LiteralPath $i.path) {
        if (Get-LockOwner $i.path) { throw "'$Id' is open in Studio Pro. Close it first." }
        $dirty = & git -C $i.path status --short
        if ($dirty -and -not $Force) {
            Write-Host $dirty
            throw "'$Id' has uncommitted work. Deal with it, or -Force."
        }
        if ($PSCmdlet.ShouldProcess($i.path, 'DELETE checkout')) {
            Remove-Item -LiteralPath $i.path -Recurse -Force
        }
    }
    $m.instances = @($m.instances | Where-Object { $_.id -ne $Id })
    Save-Manifest $m
    # Retiring the instance the parent pointed at would leave the parent aimed at a dead port,
    # and its .claude junctions dangling into a deleted checkout. Re-aim both at what is left.
    Write-ParentMcp $m
    Write-ParentAgentConfig $m
    Write-Host "Retired '$Id'."
}

# ------------------------------------------------------------- migrate -------
function Invoke-Migrate {
    if (-not $Id) { throw 'migrate needs -Id' }
    $m = Get-Manifest
    $i = Get-Instance $m $Id
    if (-not $i.pendingPath) { Write-Host "'$Id' has no pendingPath -- already in place."; return }
    if (Test-StudioProRunning) { throw 'Studio Pro is running. Close every instance first.' }
    if (Get-LockOwner $i.path) { throw "'$Id' still has a .mpr lock. Close Studio Pro." }
    if (Test-Path -LiteralPath $i.pendingPath) { throw "target already exists: $($i.pendingPath)" }

    Write-Host "move  $($i.path)"
    Write-Host "  ->  $($i.pendingPath)"
    Write-Host "A Claude Code session open in the old path will break (its hooks resolve"
    Write-Host "through CLAUDE_PROJECT_DIR). Close it first."
    if (-not $PSCmdlet.ShouldProcess($i.path, 'move checkout')) { return }

    Move-Item -LiteralPath $i.path -Destination $i.pendingPath
    $old = $i.path
    $i.path = $i.pendingPath
    $i.PSObject.Properties.Remove('pendingPath')
    if ($i.PSObject.Properties.Name -contains 'note') { $i.PSObject.Properties.Remove('note') }
    Save-Manifest $m
    Write-Marker $i | Out-Null
    Write-Host "Moved. Old path was $old" -ForegroundColor Green
    Write-Host "Studio Pro keys per-project settings (including the F5 admin port) by absolute"
    Write-Host ".mpr path, so re-select the Configuration on first open. Settings.sqlite backup:"
    Write-Host "  C:\Users\Josh\titan-agentic-config\pre-migration-backup-2026-09-08\"
}

switch ($Verb) {
    'list'    { Invoke-List }
    'doctor'  { Invoke-Doctor | Out-Null }
    'sync'    { Invoke-Sync }
    'launch'  { Invoke-Launch }
    'new'     { Invoke-New }
    'retire'  { Invoke-Retire }
    'migrate' { Invoke-Migrate }
}
