$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
function Set-Text($el, [string]$text) {
  $v = $el.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern); $v.SetValue($text)
  if ($v.Current.Value -ne $text) { throw "read-back was '$($v.Current.Value)'" }
}
try {
  "window open (stand-in: the desktop root element, which like a GroupBox has no ValuePattern)"
  $group = [Windows.Automation.AutomationElement]::RootElement
  Set-Text $group 'Import app template and modules; ...'
  "message set -- NOT REACHED"
  "arrow pressed, Commit locally chosen -- NOT REACHED"
} finally { "finally: Exit-UiInputLock" }
