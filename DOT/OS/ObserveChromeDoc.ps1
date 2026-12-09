$ErrorActionPreference="Stop"
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationTypes, UIAutomationClient
$ae=[Windows.Automation.AutomationElement]
$scope=[Windows.Automation.TreeScope]
$windows=[Windows.Automation.PropertyCondition]::new($ae::ClassNameProperty,"Chrome_WidgetWin_1")
$address=[Windows.Automation.PropertyCondition]::new($ae::NameProperty,"Address and search bar")
$deadline=[DateTime]::UtcNow.AddSeconds(12)
do {
    foreach($window in $ae::RootElement.FindAll($scope::Children,$windows)){
        try {
            $title=$window.Current.Name
            if($title -notmatch '^(.+) - Google Docs(?: - .+)?$'){continue}
            $docTitle=$Matches[1]
            if((Get-Process -Id $window.Current.ProcessId).ProcessName -ne "chrome"){continue}
            $box=$window.FindFirst($scope::Descendants,$address)
            if(!$box){continue}
            $value=$box.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
            $expected='^(https://)?docs\.google\.com/document/(u/\d+/)?d/'+[regex]::Escape($env:DOT_OBSERVE_DOC)+'(/|$)'
            if($value -match $expected){
                $docTitle | ConvertTo-Json -Compress
                exit 0
            }
        } catch [Windows.Automation.ElementNotAvailableException] {continue}
    }
    Start-Sleep -Milliseconds 250
} while([DateTime]::UtcNow -lt $deadline)
exit 1
