# Preview by default. -Apply changes only the current user's AI BOX desktop icon.
[CmdletBinding()]
param([switch]$Apply)

function Get-AiBoxShortcutInfo {
    param([string]$Path, $Shell, $Explorer)
    $folder = $Explorer.NameSpace([IO.Path]::GetDirectoryName($Path))
    $item = $folder.ParseName([IO.Path]::GetFileName($Path))
    if (-not $item -or -not $item.IsLink) { throw 'Expected an existing Windows shortcut.' }
    $link = $Shell.CreateShortcut($Path)
    [pscustomobject]@{
        Target = $link.TargetPath
        Arguments = $link.Arguments
        WorkingDirectory = $link.WorkingDirectory
        AppId = [string]$item.ExtendedProperty('System.AppUserModel.ID')
        Description = $link.Description
        Hotkey = $link.Hotkey
        WindowStyle = $link.WindowStyle
        Icon = $link.IconLocation -replace ',\s*0$', ',0'
    }
}

function Set-AiBoxDesktopIcon {
    param([string]$Desktop, [string]$LocalAppData, [switch]$Apply)
    $ErrorActionPreference = 'Stop'
    $shortcut = Join-Path $Desktop 'AI BOX.lnk'
    $app = Join-Path $LocalAppData 'Programs\AI BOX'
    $target = Join-Path $app '1.0.4\AI BOX.exe'
    $source = Join-Path $PSScriptRoot 'icon.ico'

    foreach ($path in $shortcut, $target, $source) {
        if ($path -notmatch '^[a-z]:\\' -or -not [IO.File]::Exists($path)) {
            throw 'AI BOX 1.0.4, its existing desktop shortcut and icon.ico must be local files.'
        }
        $file = Get-Item -LiteralPath $path -Force
        if ($file.LinkType -or ($file.Attributes -band 0x00401000)) {
            throw 'A link or online-only file cannot be updated.'
        }
    }
    foreach ($folder in $app, [IO.Path]::GetDirectoryName($target)) {
        if ((Get-Item -LiteralPath $folder -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw 'An unexpected application directory was found.'
        }
    }

    $shell = New-Object -ComObject WScript.Shell
    $explorer = New-Object -ComObject Shell.Application
    $original = (Get-FileHash -LiteralPath $shortcut -Algorithm SHA256).Hash
    $before = Get-AiBoxShortcutInfo $shortcut $shell $explorer
    if ($before.Target -ne $target) { throw 'The desktop shortcut targets a different application.' }

    # A content-specific path keeps Explorer from reusing an earlier cached icon.
    $digest = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
    $icon = Join-Path $app ('ava-' + $digest.Substring(0,16) + '.ico')
    $location = "$icon,0"
    if (Test-Path -LiteralPath $icon) {
        if (((Get-Item -LiteralPath $icon -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            (Get-FileHash -LiteralPath $icon -Algorithm SHA256).Hash -ne $digest) {
            throw 'An unexpected file already occupies the icon path.'
        }
        if ($before.Icon -eq $location) { return 'AI BOX already uses this icon.' }
    }
    if (-not $Apply) { return 'Verified AI BOX 1.0.4. Run with -Apply to update the desktop icon.' }

    # Verify a copy before an atomic same-directory replacement. Keep all launch settings.
    $staged = Join-Path $Desktop ('.AI-BOX-' + [guid]::NewGuid().ToString('N') + '.lnk')
    [IO.File]::Copy($shortcut, $staged, $false)
    try {
        $link = $shell.CreateShortcut($staged)
        $link.IconLocation = $location
        $link.Save()
        $after = Get-AiBoxShortcutInfo $staged $shell $explorer
        foreach ($field in 'Target','Arguments','WorkingDirectory','AppId','Description','Hotkey','WindowStyle') {
            if ($after.$field -cne $before.$field) { throw "Shortcut $field changed. The original was preserved." }
        }
        if ($after.Icon -ne $location) { throw 'Windows did not accept the icon path.' }
        if (-not [IO.File]::Exists($icon)) { [IO.File]::Copy($source, $icon, $false) }
        if ((Get-FileHash -LiteralPath $icon -Algorithm SHA256).Hash -ne $digest -or
            (Get-FileHash -LiteralPath $shortcut -Algorithm SHA256).Hash -ne $original) {
            throw 'Files changed during verification. The shortcut was left alone.'
        }
        [IO.File]::Replace($staged, $shortcut, [System.Management.Automation.Language.NullString]::Value)
        'Updated the AI BOX desktop icon. The installed application is unchanged.'
    } finally {
        if ([IO.File]::Exists($staged)) { [IO.File]::Delete($staged) }
    }
}

if ($MyInvocation.InvocationName -ne '.') {
    Set-AiBoxDesktopIcon -Desktop ([Environment]::GetFolderPath('DesktopDirectory')) -LocalAppData ([Environment]::GetFolderPath('LocalApplicationData')) -Apply:$Apply
}
