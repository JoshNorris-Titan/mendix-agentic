# Installs the studio boxes' 11.12.6 opener: writes %USERPROFILE%\open-1112.ps1, the file the "Open Studio Pro (Titan Time)"
# and "(throwaway)" tasks run, as a short script that calls open-1112.ps1 in this checkout. A different one already there
# is kept beside it as open-1112.ps1.before-<time>.bak. Running it again changes nothing. It opens and closes nothing and
# doesn't touch the tasks.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File <checkout>\planning\tools\studio-box\install.ps1
#   -Repo <dir>     another checkout to call (default: the one this file is in, refused when that is a git worktree,
#                   which goes away); -Target <file>  another file to write (the tests)
param([string]$Repo, [string]$Target = (Join-Path $env:USERPROFILE 'open-1112.ps1'))
$ErrorActionPreference = 'Stop'
function Stop-Install([string]$Message) { [Console]::Error.WriteLine("install: $Message"); exit 1 }
$given = [bool]$Repo
if (-not $given) { $Repo = Join-Path $PSScriptRoot '..\..\..' }
$Repo = [IO.Path]::GetFullPath($Repo).TrimEnd('\')
# a worktree's .git is a file, a checkout's a folder
if (-not $given -and -not (Test-Path -LiteralPath (Join-Path $Repo '.git') -PathType Container)) { Stop-Install "$Repo is a git worktree or no checkout; run this from the main checkout, or name one with -Repo" }
$opener = Join-Path $Repo 'planning\tools\studio-box\open-1112.ps1'
if (-not (Test-Path -LiteralPath $opener -PathType Leaf)) { Stop-Install "no opener at $opener; pull the checkout first" }
$text = @(
  '# Written by planning\tools\studio-box\install.ps1 in the mendix-agentic checkout; change the opener there, not here.'
  "param([ValidateSet('tt', 'throwaway')][string]`$App = 'tt')"
  "`$opener = '$($opener.Replace("'", "''"))'"
  'if (-not (Test-Path -LiteralPath $opener)) { "$(Get-Date -f s) open-1112 ${App}: not opened, no opener at $opener (is the mendix-agentic checkout there?)"; exit 1 }'
  '& $opener -App $App'
  'exit $LASTEXITCODE'
) -join "`r`n"
$text += "`r`n"
$had = if (Test-Path -LiteralPath $Target) { [IO.File]::ReadAllText($Target) } else { $null }
if ($had -ceq $text) { "already installed: $Target calls $opener"; exit 0 }
if ($null -ne $had) {
  $backup = "$Target.before-$(Get-Date -f 'yyyyMMdd-HHmmss-fff').bak"
  Copy-Item -LiteralPath $Target -Destination $backup
  "backed up: $backup"
}
# with a byte-order mark, so Windows PowerShell reads a path with an accent in it as it was written
[IO.File]::WriteAllText($Target, $text, (New-Object Text.UTF8Encoding $true))
"installed: $Target calls $opener"
