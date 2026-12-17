"script text: caf$([char]0xe9) $([char]0x2013) na$([char]0xef)ve"
Write-Host "host text: caf$([char]0xe9) $([char]0x2013)"
node -e "console.log('native (node): caf\u00e9 \u2013 na\u00efve')"
cmd /c "echo native (cmd): caf$([char]0xe9) $([char]0x2013)"
