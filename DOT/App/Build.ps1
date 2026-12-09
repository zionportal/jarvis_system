$ErrorActionPreference="Stop"
$previewDir=Join-Path $env:LOCALAPPDATA "DOT-Build/WidgetPreview"
if ($PSScriptRoot -ne $previewDir -and $args -notcontains "-Publish") {
    New-Item -ItemType Directory -Force $previewDir | Out-Null
    Get-ChildItem $PSScriptRoot -File | Where-Object { $_.Extension -in ".cs",".png",".pem",".ico" -or $_.Name -in "Build.ps1","Preview.ps1","release-public.xml" } | Copy-Item -Destination $previewDir -Force
    & "$previewDir/Build.ps1"
    return
}
Push-Location $PSScriptRoot
try {
    $compiler="$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    $params=New-Object System.Security.Cryptography.CspParameters
    $params.KeyContainerName="DOT Ava release signing v1"
    $params.ProviderType=24
    $rsa=[System.Security.Cryptography.RSACryptoServiceProvider]::new(2048,$params)
    $public=$rsa.ToXmlString($false)
    $pin=Join-Path $PSScriptRoot 'release-public.xml'
    if(Test-Path $pin) {
        if ((Get-Content $pin -Raw).Trim() -ne $public) {throw "Release signing key mismatch"}
    } else { Set-Content $pin $public -Encoding ascii }
    $minutes=[int][Math]::Floor(([DateTime]::UtcNow - [datetime]'2025-01-01').TotalMinutes)
    $version="1.0.$([int][Math]::Floor($minutes/60000)).$($minutes%60000)"
    if ((Test-Path version.txt) -and ([version]$version -le [version](Get-Content version.txt))) {throw "Release version already built this minute"}
    $source='[assembly:System.Reflection.AssemblyVersion("'+$version+'")] internal static class ReleaseKey { internal const string Public="'+$public+'"; }'
    Set-Content ReleaseKey.cs $source -Encoding ascii
    $sdk=Join-Path $env:LOCALAPPDATA "DOT-Build/WebView2/1.0.2903.40"
    if (!(Test-Path "$sdk/lib/net462/Microsoft.Web.WebView2.Core.dll")) {
        New-Item -ItemType Directory -Force $sdk | Out-Null
        Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg" -OutFile "$sdk/package.zip"
        Expand-Archive "$sdk/package.zip" $sdk -Force
    }
    $speech=Get-ChildItem "$env:windir/Microsoft.NET/assembly/GAC_MSIL/System.Speech" -Recurse -Filter System.Speech.dll | Select-Object -First 1
    if (!$speech) { throw "Windows desktop speech recognition assembly missing" }
    $refs=@("/r:$($speech.FullName)")
    foreach ($lib in "Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll") {
        $refs += "/r:$sdk/lib/net462/$lib","/resource:$sdk/lib/net462/$lib,$lib"
    }
    $checkDir=Join-Path $env:LOCALAPPDATA "DOT-Build/WeatherCheck"
    New-Item -ItemType Directory -Force $checkDir | Out-Null
    $candidate=Join-Path $checkDir "Ava.exe"
    & $compiler /nologo /platform:x64 @refs /resource:"$sdk/runtimes/win-x64/native/WebView2Loader.dll,WebView2Loader.dll" /resource:orb-states.png,orb-states.png /resource:racine-radar-reference.png,racine-radar-reference.png /resource:clinic-preview.png,clinic.png /resource:voice-host.pem,voice-host.pem /target:winexe /win32icon:Ava.ico /r:System.Web.Extensions.dll /r:System.Net.Http.dll "/out:$candidate" ClientBoard.cs InboxTray.cs NotificationCanvas.cs WorkbenchCard.cs VoicePanel.cs AvaWidget.cs Updates.cs ReleaseKey.cs
    if ($LASTEXITCODE) {throw "Widget compilation failed"}
    $snapshot=Join-Path $checkDir "WeatherSnapshot.exe"
    $render=Join-Path $checkDir "candidate.png"
    & $compiler /nologo /r:System.Web.Extensions.dll "/out:$snapshot" WeatherSnapshot.cs
    if ($LASTEXITCODE) {throw "Weather snapshot compilation failed"}
    & $snapshot $candidate $render
    if ($LASTEXITCODE) {throw "Weather snapshot rendering failed"}
    if ((Get-FileHash $render).Hash -ne (Get-FileHash weather-approved.png).Hash) {
        throw "Weather design differs from the approved Jupiter preview. Inspect $render."
    }
    Copy-Item -LiteralPath $candidate -Destination Ava.exe -Force
    & $compiler /nologo /target:winexe /win32icon:Ava.ico /resource:Ava.exe,Ava.exe /out:DOT-Setup.exe Setup.cs
    if ($LASTEXITCODE) {throw "Installer compilation failed"}
    [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'Ava.sig'),$rsa.SignData([IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'Ava.exe')),'SHA256'))
    Set-Content version.txt $version -Encoding ascii
    if ($PSScriptRoot -eq $previewDir) {Write-Output "Preview built at $previewDir"; return}
    & python (Join-Path $PSScriptRoot "../OS/source_backup.py") $version
    if ($LASTEXITCODE) {throw "Build completed. Source backup pending; rerun source_backup.py with the same version to retry."}
} finally { Pop-Location }

