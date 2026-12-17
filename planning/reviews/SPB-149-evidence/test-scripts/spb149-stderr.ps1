$ErrorActionPreference = 'Stop'
"lock: stand-in line"
do { $ping = node -e "console.error('connection refused (test)'); process.exit(1)"; $ok = $true } until ($ok)
"mcp: after the native call that wrote to stderr"
