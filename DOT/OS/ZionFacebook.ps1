$ErrorActionPreference="Stop"
Add-Type -AssemblyName UIAutomationTypes,UIAutomationClient
$a=[Windows.Automation.AutomationElement]
$d=[Windows.Automation.TreeScope]::Descendants
$all=[Windows.Automation.Condition]::TrueCondition
$walker=[Windows.Automation.TreeWalker]::ControlViewWalker
$w=$null
foreach($candidate in $a::RootElement.FindAll([Windows.Automation.TreeScope]::Children,$all)){
 if($candidate.Current.Name -notmatch 'Facebook.*Google Chrome'){continue}
 foreach($pane in $candidate.FindAll([Windows.Automation.TreeScope]::Children,$all)){if($pane.Current.Name -match 'Facebook.*Google Chrome - Zion \(Zion Port\)$'){$w=$candidate}}
}
if(!$w){throw 'Zion Port Facebook feed unavailable'}
function buttons { $w.FindAll($d,[Windows.Automation.PropertyCondition]::new($a::ControlTypeProperty,[Windows.Automation.ControlType]::Button)) }

$req=ConvertFrom-Json $env:DOT_FB_REQUEST
$box=$w.FindFirst($d,[Windows.Automation.PropertyCondition]::new($a::NameProperty,"Address and search bar"))
$url=$box.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
$onPost=($req.action -eq "comment" -and $url -match "^(https://)?(www\.)?facebook\.com/[^ ]+" -and @(buttons | Where-Object {$_.Current.Name -eq ("Actions for this post by "+$req.author)}).Count -eq 1)
if(!$onPost -and $url -notmatch '^(https://)?(www\.)?facebook\.com/?$'){throw "Open the Facebook home feed first"}
$label=if($req.action -eq 'like'){"React with Like to "+$req.author+"'s post"}else{"Comment on "+$req.author+"'s post"}
$targets=@(buttons | Where-Object {$_.Current.Name -eq $label -or ($req.action -eq 'comment' -and $_.Current.Name.StartsWith($label+', '))})
if($targets.Count -ne 1){throw "Unique post control unavailable"}
if(!$onPost){$targets[0].GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()}
if($req.action -eq 'like'){
 Start-Sleep -Milliseconds 700
 (buttons | Where-Object {$_.Current.Name.Contains($req.author) -and $_.Current.Name -match 'reaction|Remove|Unlike'} | ForEach-Object {$_.Current.Name}) -join ' '
}else{
 Start-Sleep -Seconds 1
 $edit=$w.FindFirst($d,[Windows.Automation.PropertyCondition]::new($a::NameProperty,"Comment as David Morgan"))
 if(!$edit){throw "Editor unavailable"}
 $edit.SetFocus()
 Start-Sleep -Milliseconds 250
 if(![Windows.Automation.Automation]::Compare($edit,$a::FocusedElement)){throw "Editor not focused"}
 if($edit.Current.ControlType -ne [Windows.Automation.ControlType]::Edit -or $edit.Current.Name -notmatch 'comment'){throw 'Comment editor focus unverified'}
 Add-Type -AssemblyName System.Windows.Forms
 [Windows.Forms.SendKeys]::SendWait($req.message)
 [Windows.Forms.SendKeys]::SendWait('{ENTER}')
 Start-Sleep -Seconds 2
 if(!$w.FindFirst($d,[Windows.Automation.PropertyCondition]::new($a::NameProperty,$req.message))){throw 'Submission attempted; verify before retrying'}
 'Comment visible'
}
