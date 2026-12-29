# SPB-292 stand-in for Studio Pro 11.17's App Explorer, a web page (its elements as read live on 11.17.0, in
# planning/reviews/spb-292-evidence/): a Document "Component Host" that offers scrolling but never scrolls, in it one
# search box named "Search." with no id of its own kind, and a grid "tree" that offers scrolling only while its rows don't
# fit. Each row is a TreeItem named by its label whose automation id ends in the document's id in the model, with a DataItem
# in it named "Expand X X" (a module's with its version) or, for a row that can't be opened, just X, and an icon with no id.
# The tree is the unlucky one: module Admin holds a folder named as the module Reporting, with an MF_Export of its own;
# Reporting holds a folder MF_Export before its flow MF_Export, and an MF_Export2 before both.
# A search shows its rows opened; emptying the box shows the tree as it was before, closed rows closed again. A row opens
# through its ExpandCollapse pattern. -Open: names (HelpTexts) of rows open from the start.
# -Many: another tree: the Marketplace module Aaa with 30 flows MF_Export_<n>, and after it an MF_Export in the Marketplace
# module Market (in the closed group), in Reporting's folder Exports, and at the root of Other: none is on the first screen
# of a search, and no row there has the flow's exact name.
# -Usages <n>: a second page, Find Results, after the App Explorer, saying it found this many usages of Reporting.MF_Export
# (-For: of another flow) and holding two rows whose cells are named as a module and as that flow. Putting '!usages' in the
# App Explorer's box is a new search for Reporting.MF_Export that finds two others: the text changes after 1 s, the rows
# after -RowsAfter s (0: never).
# -Slice: only some of Aaa's flows have rows until there is a search, as in a page scrolled down inside a big module.
# -NoExplorer: the App Explorer's page isn't there (another tab in front of it) until the Find Results page is given a value.
# -NoIds: rows whose automation ids don't end in a document's id. -Life/-Info as app-explorer-standin.ps1.
# A row's HelpText is a short name for the test. Nothing is activated.
param([Parameter(Mandatory)][string]$Info, [int]$LifeSec = 120, [switch]$Many, [switch]$NoIds, [string]$Usages = '', [string]$For = 'Reporting.MF_Export', [int]$RowsAfter = 0, [switch]$Slice, [switch]$NoExplorer, [string[]]$Open = @())
$Open = @($Open | ForEach-Object { $_ -split "," })   # -File passes a list as one text
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, UIAutomationProvider, UIAutomationTypes
Add-Type -ReferencedAssemblies PresentationFramework, PresentationCore, WindowsBase, UIAutomationProvider, UIAutomationTypes, System.Xaml -TypeDefinition @'
using System.Collections.Generic; using System.Windows; using System.Windows.Automation; using System.Windows.Automation.Peers; using System.Windows.Automation.Provider; using System.Windows.Controls;
public class WebRow { public string Name, Cell, Id, Help, Parent; public bool Opens, IsOpen; public override string ToString() { return Name; } }
public class WebPage : DockPanel { public string Component; public System.Action OnSet; protected override AutomationPeer OnCreateAutomationPeer() { return new PagePeer(this); } }
public class PagePeer : FrameworkElementAutomationPeer, IScrollProvider, IValueProvider {
  public PagePeer(WebPage p) : base(p) { }
  protected override AutomationControlType GetAutomationControlTypeCore() { return AutomationControlType.Document; }
  protected override string GetNameCore() { return "Component Host"; }
  public override object GetPattern(PatternInterface i) { return i == PatternInterface.Scroll || i == PatternInterface.Value ? this : base.GetPattern(i); }
  public string Value { get { return "http://127.0.0.1:8833/component/" + ((WebPage)Owner).Component + "/?theme=Light"; } } public bool IsReadOnly { get { return false; } } public void SetValue(string v) { var a = ((WebPage)Owner).OnSet; if (a != null) a(); }
  public bool HorizontallyScrollable { get { return false; } } public bool VerticallyScrollable { get { return false; } }
  public double HorizontalScrollPercent { get { return -1; } } public double VerticalScrollPercent { get { return -1; } }
  public double HorizontalViewSize { get { return 100; } } public double VerticalViewSize { get { return 100; } }
  public void Scroll(ScrollAmount h, ScrollAmount v) { } public void SetScrollPercent(double h, double v) { }
}
public class WebNode : StackPanel { public string Label; public AutomationControlType Kind; protected override AutomationPeer OnCreateAutomationPeer() { return new NodePeer(this); } }
public class NodePeer : FrameworkElementAutomationPeer {
  public NodePeer(WebNode n) : base(n) { }
  protected override AutomationControlType GetAutomationControlTypeCore() { return ((WebNode)Owner).Kind; }
  protected override string GetNameCore() { return ((WebNode)Owner).Label; }
  protected override bool IsControlElementCore() { return true; }
}
public class WebCell : TextBlock { public string Cell; protected override AutomationPeer OnCreateAutomationPeer() { return new CellPeer(this); } }
public class CellPeer : FrameworkElementAutomationPeer {
  public CellPeer(WebCell c) : base(c) { }
  protected override AutomationControlType GetAutomationControlTypeCore() { return AutomationControlType.DataItem; }
  protected override string GetNameCore() { return ((WebCell)Owner).Cell; }
  protected override bool IsControlElementCore() { return true; }
}
public class WebTree : ListBox { public System.Action<WebRow, bool> Toggle; protected override AutomationPeer OnCreateAutomationPeer() { return new TreePeer(this); } }
public class TreePeer : ListBoxAutomationPeer {
  public TreePeer(WebTree t) : base(t) { }
  protected override AutomationControlType GetAutomationControlTypeCore() { return AutomationControlType.DataGrid; }
  protected override string GetNameCore() { return "tree"; }
  protected override ItemAutomationPeer CreateItemAutomationPeer(object item) { return new RowPeer(item, this); }
  public override object GetPattern(PatternInterface i) {
    var o = base.GetPattern(i); var s = o as IScrollProvider;
    return i == PatternInterface.Scroll && (s == null || !s.VerticallyScrollable) ? null : i == PatternInterface.Scroll ? new TreeScroll(s) : o;
  }
}
// once the rows fit, the next page is refused, as in a web page
public class TreeScroll : IScrollProvider {
  readonly IScrollProvider s; public TreeScroll(IScrollProvider o) { s = o; }
  public bool HorizontallyScrollable { get { return s.HorizontallyScrollable; } } public bool VerticallyScrollable { get { return s.VerticallyScrollable; } }
  public double HorizontalScrollPercent { get { return s.HorizontalScrollPercent; } } public double VerticalScrollPercent { get { return s.VerticalScrollPercent; } }
  public double HorizontalViewSize { get { return s.HorizontalViewSize; } } public double VerticalViewSize { get { return s.VerticalViewSize; } }
  void Check() { if (!s.VerticallyScrollable) throw new System.InvalidOperationException("the rows fit"); }
  public void Scroll(ScrollAmount h, ScrollAmount v) { Check(); s.Scroll(h, v); } public void SetScrollPercent(double h, double v) { Check(); s.SetScrollPercent(h, v); }
}
public class RowPeer : ListBoxItemAutomationPeer, IExpandCollapseProvider {
  readonly WebTree tree;
  public RowPeer(object item, SelectorAutomationPeer t) : base(item, t) { tree = (WebTree)t.Owner; }
  public override object GetPattern(PatternInterface i) { return i == PatternInterface.ExpandCollapse ? (R.Opens ? this : null) : base.GetPattern(i); }
  public ExpandCollapseState ExpandCollapseState { get { return R.IsOpen ? ExpandCollapseState.Expanded : ExpandCollapseState.Collapsed; } }
  public void Expand() { tree.Toggle(R, true); } public void Collapse() { tree.Toggle(R, false); }
  WebRow R { get { return (WebRow)Item; } }
  protected override AutomationControlType GetAutomationControlTypeCore() { return AutomationControlType.TreeItem; }
  protected override string GetNameCore() { return R.Name; }
  protected override string GetAutomationIdCore() { return "react-aria8431644209-:rr:-" + R.Id; }
  protected override string GetHelpTextCore() { return R.Help; }
}
'@
$ids = @{}
$nodes = New-Object 'System.Collections.Generic.List[WebRow]'
function Add-Row([string]$help, [string]$name, [string]$parent, [string]$version, [switch]$Leaf) {
  $n = $nodes.Count + 1
  $id = if ($NoIds) { ":r$n`:" } else { '{0:x8}-1111-4222-8333-444455556666' -f $n }
  $cell = if ($Leaf) { $name } else { "Expand $name $name$(if ($version) { " [$version]" })" }
  $nodes.Add((New-Object WebRow -Property @{ Name = $name; Cell = $cell; Id = $id; Help = $help; Parent = $parent; Opens = -not $Leaf }))
}
Add-Row 'app' "App 'Stand-in'" ''
if ($Many) {
  Add-Row 'group' 'Marketplace modules' 'app'
  Add-Row 'aaa' 'Aaa' 'group' 'mp 1.0.0'
  1..30 | ForEach-Object { Add-Row "aaa-$_" "MF_Export_$_" 'aaa' -Leaf }
  Add-Row 'market' 'Market' 'group' 'mp 2.0.0'
  Add-Row 'market-doc' 'MF_Export' 'market' -Leaf
  Add-Row 'reporting' 'Reporting' '' '1.0.0'
  Add-Row 'reporting-exports' 'Exports' 'reporting'
  Add-Row 'folder-doc' 'MF_Export' 'reporting-exports' -Leaf
  Add-Row 'other' 'Other' '' '1.0.0'
  Add-Row 'root-doc' 'MF_Export' 'other' -Leaf; Add-Row 'late-doc' 'Zz_Late' 'other' -Leaf
} else {
  Add-Row 'admin' 'Admin' '' 'mp 4.3.2'
  Add-Row 'admin-folder-reporting' 'Reporting' 'admin'
  Add-Row 'admin-doc' 'MF_Export' 'admin-folder-reporting' -Leaf
  Add-Row 'reporting' 'Reporting' '' '1.0.0'
  Add-Row 'reporting-2' 'MF_Export2' 'reporting' -Leaf
  Add-Row 'reporting-folder' 'MF_Export' 'reporting'
  Add-Row 'reporting-doc' 'MF_Export' 'reporting' -Leaf
}
$by = @{}; foreach ($n in $nodes) { $by[$n.Help] = $n }
$w = [Windows.Markup.XamlReader]::Parse(@'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Title="Stand-in Studio Pro 11.17" Width="420" Height="420" Left="20" Top="20" WindowStartupLocation="Manual" ShowActivated="False" />
'@)
$page = New-Object WebPage -Property @{ Component = 'app-explorer' }; $all = New-Object Windows.Controls.DockPanel; $w.Content = $all
function New-Node([string]$kind, [string]$label, $kids = @()) { $n = New-Object WebNode -Property @{ Label = $label; Kind = $kind; MinHeight = 4 }; foreach ($k in $kids) { [void]$n.Children.Add($k) }; $n }
if (-not $NoExplorer) { [void]$all.Children.Add($page) }
if ($Usages) {
  $page.Height = 230; [Windows.Controls.DockPanel]::SetDock($page, 'Top')
  $row = { param($i, $doc) New-Node 'DataItem' "$i" @(@('', "$i", 'Reporting', $doc, "Call microflow activity 'MF_Export'", 'Microflow') | ForEach-Object { New-Node 'DataItem' $_ }) }
  $said = New-Node 'Text' "Found $Usages usage(s) of microflow '$For'"
  $table = New-Node 'DataGrid' 'Find results table' @((New-Node 'DataItem' 'Module 100 pixels Document 100 pixels' @(New-Node 'DataItem' 'Module 100 pixels')), (& $row 1 'ACT_One'), (& $row 2 'MF_Export'))
  $found = New-Object WebPage -Property @{ Component = 'find-results' }; [void]$found.Children.Add((New-Node 'Group' '' @($said, $table))); [void]$all.Children.Add($found)
  if ($NoExplorer) { $found.OnSet = { $found.OnSet = $null; $all.Children.Insert(0, $page) } }
}
function Start-After([int]$s, [scriptblock]$do) { $t = New-Object Windows.Threading.DispatcherTimer; $t.Interval = [TimeSpan]::FromSeconds($s); $t.Tag = $do; $t.Add_Tick({ param($me, $e) $me.Stop(); & $me.Tag }); $t.Start() }
function Start-NewUsages {
  Start-After 1 { $n = New-Node 'Text' "Found 2 usage(s) of microflow 'Reporting.MF_Export'"; $g = $said.Parent; $g.Children.RemoveAt(0); $g.Children.Insert(0, $n) }
  if ($RowsAfter) { Start-After $RowsAfter { $table.Children.RemoveAt(2); $table.Children.RemoveAt(1); [void]$table.Children.Add((& $row 1 'ACT_New')); [void]$table.Children.Add((& $row 2 'ACT_Newer')) } }
}
$search = New-Object Windows.Controls.TextBox
[Windows.Automation.AutomationProperties]::SetName($search, 'Search.'); [Windows.Automation.AutomationProperties]::SetAutomationId($search, 'react-aria8431644209-:rf:'); [Windows.Automation.AutomationProperties]::SetHelpText($search, 'explorer')
[Windows.Controls.DockPanel]::SetDock($search, 'Top'); [void]$page.Children.Add($search)
$tree = New-Object WebTree; [void]$page.Children.Add($tree)
[Windows.Controls.VirtualizingStackPanel]::SetIsVirtualizing($tree, $false)
$f = New-Object Windows.FrameworkElementFactory ([WebCell]); $f.AddHandler([Windows.FrameworkElement]::LoadedEvent, [Windows.RoutedEventHandler]{ param($s, $e) $s.Cell = $s.DataContext.Cell; $s.Text = $s.DataContext.Name })
$tree.ItemTemplate = New-Object Windows.DataTemplate -Property @{ VisualTree = $f }
foreach ($n in $nodes) { $n.IsOpen = $Open -contains $n.Help }
function Update-Rows {
  $text = $search.Text.Trim(); $show = @{}; $under = @{}   # under: opened by the search, for as long as it lasts
  foreach ($n in $nodes) {
    if ($text) { if ($n.Name -like "*$text*") { for ($a = $n; $a; $a = $by["$($a.Parent)"]) { $show[$a.Help] = $true; if ($a -ne $n) { $under[$a.Help] = $true } } } }
    else { $up = $true; for ($a = $by["$($n.Parent)"]; $a; $a = $by["$($a.Parent)"]) { if (-not $a.IsOpen) { $up = $false } }; if ($up) { $show[$n.Help] = $true } }
  }
  $l = New-Object 'System.Collections.Generic.List[WebRow]'
  foreach ($n in $nodes) { if ($show[$n.Help]) { if ($n.Opens) { $n.Cell = $n.Cell -creplace '^(Expand|Collapse) ', $(if ($n.IsOpen -or $under[$n.Help]) { 'Collapse ' } else { 'Expand ' }) }; $l.Add($n) } }
  if ($Slice -and -not $text) { $l = [WebRow[]]@($l | Where-Object { $_.Help -match '^aaa-' }) }
  $tree.ItemsSource = $l
}
$search.Add_TextChanged({ if ($search.Text -eq '!usages') { Start-NewUsages } else { Update-Rows } })
$tree.Toggle = { param($row, $to) $row.IsOpen = $to; Update-Rows }
Update-Rows
$w.Add_ContentRendered({ $h = (New-Object Windows.Interop.WindowInteropHelper($w)).Handle; "$PID $h" | Set-Content $Info })
$stop = New-Object Windows.Threading.DispatcherTimer; $stop.Interval = [TimeSpan]::FromSeconds($LifeSec); $stop.Add_Tick({ $w.Close() }); $stop.Start()
[void]$w.ShowDialog()
