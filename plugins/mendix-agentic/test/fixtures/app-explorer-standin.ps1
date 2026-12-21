# SPB-034 stand-in for Studio Pro 11.12.6's App Explorer: a WPF window with a grid of tree rows (the App Explorer is a
# flat grid whose rows are DataItems named after what they show) and its own search box (AutomationId SearchBox), plus a
# second pane ("Toolbox") with a search box of the same id that comes first in the window, as Studio Pro's other panes have.
# The tree is as 11.12.6 shows the throwaway: the App's row is closed, so its "Marketplace modules" group and the
# Marketplace modules in it have no rows at all until something opens them. A row's icon is an Image whose AutomationId is
# its kind ('Folder', 'Microflow', ...), as Studio Pro's are; each row's HelpText is a unique id, for the test to tell
# same-named rows apart.
# Search as Studio Pro's: a search shows every row whose name contains the text, with all its ancestors, and opens those
# ancestors; emptying the box shows the tree again with them still open.
# -Tree folder-module: module Admin holds a folder named "Reporting" (the name of another module) with its own MF_Export,
#   before the module Reporting and its MF_Export (the review's case: a folder named after a module isn't the module).
# -Tree many: 15 Marketplace modules, each with an MF_Probe, ahead of Administration and its MF_Probe, so a search for
#   MF_Probe shows Administration below the first screen of results (the second review's case).
# -SearchFindsNothing: a search shows no rows at all (a search that doesn't bring the document up).
# A third pane ("Find Results"), after the App Explorer, has a grid of its own with a row named MF_Stray: the App
# Explorer's rows are its grid's only, never another pane's.
# -Open: ids of rows open from the start (e.g. main: module Main's documents have rows without a search).
# Nothing is activated. Writes "<pid> <main hwnd>" and a newline to -Info once shown; closes itself after -LifeSec.
param([Parameter(Mandatory)][string]$Info, [int]$LifeSec = 120, [ValidateSet('marketplace', 'folder-module', 'many')][string]$Tree = 'marketplace',
      [switch]$SearchFindsNothing, [string[]]$Open = @())
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
Add-Type -TypeDefinition @'
public class AxRow {
  public string Name { get; set; } public string Icon { get; set; } public string Id { get; set; } public int Parent { get; set; }
  public override string ToString() { return Name; }
}
'@
$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="Stand-in Studio Pro" Width="560" Height="520" Left="20" Top="20" WindowStartupLocation="Manual" ShowActivated="False">
  <Grid>
    <Grid.ColumnDefinitions><ColumnDefinition Width="130" /><ColumnDefinition Width="*" /><ColumnDefinition Width="110" /></Grid.ColumnDefinitions>
    <GroupBox Grid.Column="0" Header="Toolbox" AutomationProperties.Name="Toolbox">
      <TextBox x:Name="OtherSearch" AutomationProperties.AutomationId="SearchBox" AutomationProperties.HelpText="toolbox" />
    </GroupBox>
    <GroupBox Grid.Column="1" Header="App Explorer" AutomationProperties.Name="App Explorer">
      <DockPanel>
        <TextBox x:Name="Search" DockPanel.Dock="Top" AutomationProperties.AutomationId="SearchBox" AutomationProperties.HelpText="explorer" />
        <DataGrid x:Name="Grid" AutoGenerateColumns="False" HeadersVisibility="None" IsReadOnly="True" CanUserAddRows="False">
          <DataGrid.RowStyle>
            <Style TargetType="DataGridRow"><Setter Property="AutomationProperties.HelpText" Value="{Binding Id}" /></Style>
          </DataGrid.RowStyle>
          <DataGrid.Columns>
            <DataGridTemplateColumn>
              <DataGridTemplateColumn.CellTemplate>
                <DataTemplate>
                  <StackPanel Orientation="Horizontal">
                    <Image Width="16" Height="16" AutomationProperties.AutomationId="{Binding Icon}" />
                    <TextBlock Text="{Binding Name}" />
                  </StackPanel>
                </DataTemplate>
              </DataGridTemplateColumn.CellTemplate>
            </DataGridTemplateColumn>
          </DataGrid.Columns>
        </DataGrid>
      </DockPanel>
    </GroupBox>
    <GroupBox Grid.Column="2" Header="Find Results" AutomationProperties.Name="Find Results">
      <DataGrid x:Name="Other" AutoGenerateColumns="False" HeadersVisibility="None" IsReadOnly="True" CanUserAddRows="False">
        <DataGrid.RowStyle>
          <Style TargetType="DataGridRow"><Setter Property="AutomationProperties.HelpText" Value="{Binding Id}" /></Style>
        </DataGrid.RowStyle>
        <DataGrid.Columns>
          <DataGridTemplateColumn>
            <DataGridTemplateColumn.CellTemplate>
              <DataTemplate>
                <StackPanel Orientation="Horizontal">
                  <Image Width="16" Height="16" AutomationProperties.AutomationId="{Binding Icon}" />
                  <TextBlock Text="{Binding Name}" />
                </StackPanel>
              </DataTemplate>
            </DataGridTemplateColumn.CellTemplate>
          </DataGridTemplateColumn>
        </DataGrid.Columns>
      </DataGrid>
    </GroupBox>
  </Grid>
</Window>
'@
$w = [Windows.Markup.XamlReader]::Parse($xaml)
$search = $w.FindName('Search'); $grid = $w.FindName('Grid')
$other = New-Object 'System.Collections.Generic.List[AxRow]'; $other.Add((New-Object AxRow -Property @{ Name = 'MF_Stray'; Icon = 'Microflow'; Id = 'other-stray'; Parent = -1 }))
$w.FindName('Other').ItemsSource = $other
# name, icon, id, parent index (-1: a top row)
$spec = if ($Tree -eq 'many') {
  $l = New-Object System.Collections.ArrayList
  [void]$l.Add(@("App 'Stand-in'", 'Project', 'app', -1))
  [void]$l.Add(@('Marketplace modules', 'ModuleImported', 'group', 0))
  for ($k = 1; $k -le 15; $k++) { $mi = $l.Count; [void]$l.Add(@("Aaa$k", 'ModuleImported', "aaa$k", 1)); [void]$l.Add(@('MF_Probe', 'Microflow', "aaa$k-doc", $mi)) }
  $ai = $l.Count; [void]$l.Add(@('Administration', 'ModuleImported', 'admin', 1)); [void]$l.Add(@('MF_Probe', 'Microflow', 'admin-doc', $ai))
  [void]$l.Add(@('Main', 'ModuleResource', 'main', -1))
  ,$l.ToArray()
} elseif ($Tree -eq 'folder-module') { @(
  @("App 'Stand-in'", 'Project', 'app', -1),
  @('Admin', 'ModuleResource', 'admin', -1),
  @('Reporting', 'Folder', 'admin-folder-reporting', 1),   # a folder in Admin named as another module
  @('MF_Export', 'Microflow', 'admin-doc', 2),             # the same flow name, in Admin
  @('Reporting', 'ModuleResource', 'reporting', -1),
  @('MF_Export', 'Microflow', 'reporting-doc', 4)          # the flow asked for: Reporting.MF_Export
) } else { @(
  @("App 'Stand-in'", 'Project', 'app', -1),
  @('Settings', 'Settings', 'settings', 0),
  @('Marketplace modules', 'ModuleImported', 'group', 0),
  @('Administration', 'ModuleImported', 'admin', 2),
  @('MF_Probe', 'Folder', 'admin-folder', 3),          # a folder named as the flow, before it
  @('User Management', 'Folder', 'admin-um', 3),
  @('User', 'Folder', 'admin-user', 5),
  @('MF_Probe', 'Microflow', 'admin-doc', 6),
  @('System', 'Module', 'system', -1),
  @('MyFirstModule', 'ModuleResource', 'mfm', -1),
  @('MF_Other', 'Microflow', 'mfm-other', 9),
  @('Main', 'ModuleResource', 'main', -1),
  @('MF_Probe', 'Microflow', 'main-doc', 11)           # the same name in another module, after it
) }
$nodes = @($spec | ForEach-Object { New-Object AxRow -Property @{ Name = $_[0]; Icon = $_[1]; Id = $_[2]; Parent = $_[3] } })
$script:isOpen = @{}
for ($i = 0; $i -lt $nodes.Count; $i++) { if ($Open -contains $nodes[$i].Id) { $script:isOpen[$i] = $true } }
function Get-Ancestors([int]$i) { $a = @(); for ($p = $nodes[$i].Parent; $p -ge 0; $p = $nodes[$p].Parent) { $a += $p }; $a }
function Update-Rows {
  $text = $search.Text.Trim()
  $show = @{}
  if ($text -and $SearchFindsNothing) { }
  elseif ($text) {
    for ($i = 0; $i -lt $nodes.Count; $i++) {
      if ($nodes[$i].Name -like "*$text*") { $show[$i] = $true; foreach ($a in Get-Ancestors $i) { $show[$a] = $true; $script:isOpen[$a] = $true } }
    }
  } else {
    for ($i = 0; $i -lt $nodes.Count; $i++) { if (@(Get-Ancestors $i | Where-Object { -not $script:isOpen[$_] }).Count -eq 0) { $show[$i] = $true } }
  }
  $list = New-Object 'System.Collections.Generic.List[AxRow]'
  for ($i = 0; $i -lt $nodes.Count; $i++) { if ($show[$i]) { $list.Add($nodes[$i]) } }
  $grid.ItemsSource = $list
}
$search.Add_TextChanged({ Update-Rows })
Update-Rows
$w.Add_ContentRendered({ $h = (New-Object Windows.Interop.WindowInteropHelper($w)).Handle; "$PID $h" | Set-Content $Info })
$stop = New-Object Windows.Threading.DispatcherTimer; $stop.Interval = [TimeSpan]::FromSeconds($LifeSec); $stop.Add_Tick({ $w.Close() }); $stop.Start()
[void]$w.ShowDialog()
