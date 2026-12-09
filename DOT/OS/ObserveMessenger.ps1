$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationTypes, UIAutomationClient
$a = [Windows.Automation.AutomationElement]
$d = [Windows.Automation.TreeScope]::Descendants
$children = [Windows.Automation.TreeScope]::Children
$all = [Windows.Automation.Condition]::TrueCondition
function Named($parent, $name) {
    $parent.FindFirst($d, [Windows.Automation.PropertyCondition]::new($a::NameProperty, $name))
}
function MessengerWindow {
    foreach ($win in $a::RootElement.FindAll($children, $all)) {
        if ($win.Current.Name -notmatch 'Messenger.*Google Chrome') { continue }
        if ((Get-Process -Id $win.Current.ProcessId).ProcessName -ne 'chrome') { continue }
        if (!($win.FindAll($children, $all) | Where-Object { $_.Current.Name -like '* (Zion Port)' })) { continue }
        $address = Named $win 'Address and search bar'
        if ($address -and $address.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value -match '^(https://)?(www\.)?facebook\.com/messages(/|$)') { return $win }
    }
}
$limit = [datetime]::UtcNow.AddSeconds(8)
do {
    $window = MessengerWindow
    if ($window) {
        if (Named $window 'Enter your PIN to restore your chats') { '{"status":"pin_required"}'; exit }
        $tab = Named $window 'Unread'
        if ($tab) { break }
    }
    Start-Sleep -Milliseconds 250
} while ([datetime]::UtcNow -lt $limit)
if (!$tab) { '{"status":"unavailable"}'; exit }
$selection = $tab.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern)
$selection.Select()
Start-Sleep -Milliseconds 650
do {
    if ($selection.Current.IsSelected) {
        $grid = $window.FindFirst($d,[Windows.Automation.PropertyCondition]::new($a::ControlTypeProperty,[Windows.Automation.ControlType]::DataGrid))
        if ($grid -and $grid.Current.Name -eq 'Chats') {
            if (Named $grid 'No unread chats') { '{"status":"empty"}'; exit }
            $rows = @($grid.FindAll($d,[Windows.Automation.PropertyCondition]::new($a::ControlTypeProperty,[Windows.Automation.ControlType]::DataItem)) | ForEach-Object { if ($_.Current.Name.Trim()) { $_.Current.Name } } | Select-Object -Unique -First 5)
            if ($rows.Count) { @{status='visible_unread'; conversations=$rows} | ConvertTo-Json -Compress; exit }
        }
    }
    Start-Sleep -Milliseconds 250
} while ([datetime]::UtcNow -lt $limit)
'{"status":"unavailable"}'
