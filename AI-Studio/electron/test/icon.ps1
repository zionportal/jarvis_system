# Offline Windows test. All shortcuts and the placeholder EXE live under a new temp root.
$ErrorActionPreference = 'Stop'
$electron = Split-Path -Parent $PSScriptRoot
. (Join-Path $electron 'Set-AiBoxIcon.ps1')
$iconFile = Join-Path $electron 'icon.ico'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class AvaIconTest {
    [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    public static extern IntPtr LoadImage(IntPtr instance, string name, uint type, int cx, int cy, uint flags);
    [DllImport("user32.dll")]
    public static extern bool DestroyIcon(IntPtr handle);
    [StructLayout(LayoutKind.Sequential)]
    struct Key { public Guid id; public uint number; }
    [StructLayout(LayoutKind.Sequential)]
    struct Value { public ushort type, a, b, c; public IntPtr text, pad; }
    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Store {
        void GetCount(out uint count);
        void GetAt(uint index, out Key key);
        void GetValue(ref Key key, out Value value);
        void SetValue(ref Key key, ref Value value);
        void Commit();
    }
    [DllImport("shell32.dll", CharSet=CharSet.Unicode, PreserveSig=false)]
    static extern void SHGetPropertyStoreFromParsingName(string path, IntPtr context, uint flags, ref Guid iid, out Store store);
    public static void SetTestId(string path, string text) {
        Guid iid = typeof(Store).GUID;
        Store store;
        SHGetPropertyStoreFromParsingName(path, IntPtr.Zero, 2, ref iid, out store);
        Key key = new Key { id = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), number = 5 };
        Value value = new Value { type = 31, text = Marshal.StringToCoTaskMemUni(text) };
        try { store.SetValue(ref key, ref value); store.Commit(); }
        finally { Marshal.FreeCoTaskMem(value.text); Marshal.FinalReleaseComObject(store); }
    }
}
'@
foreach ($size in 16,20,24,28,32,40,48,56,64,80,96,128,256) {
    $handle = [AvaIconTest]::LoadImage([IntPtr]::Zero, $iconFile, 1, $size, $size, 0x10)
    if($handle -eq [IntPtr]::Zero) { throw "Windows cannot load the $size px icon" }
    try {
        $image = [System.Drawing.Icon]::FromHandle($handle).ToBitmap()
        try {
            if ($image.Width -ne $size -or $image.Height -ne $size -or
                $image.GetPixel(0,0).A -ne 0 -or $image.GetPixel($size/2,$size/2).A -ne 255) {
                throw "Unexpected $size px image"
            }
        } finally { $image.Dispose() }
    } finally { [void][AvaIconTest]::DestroyIcon($handle) }
}
Write-Output 'PASS Windows icon handles and transparency'

$root = Join-Path ([IO.Path]::GetTempPath()) ('ava-icon-' + [guid]::NewGuid().ToString('N'))
$desktop = Join-Path $root 'Desktop'
$app = Join-Path $root 'Programs\AI BOX'
$version = Join-Path $app '1.0.4'
$target = Join-Path $version 'AI BOX.exe'
$shortcut = Join-Path $desktop 'AI BOX.lnk'
$digest = (Get-FileHash -LiteralPath $iconFile -Algorithm SHA256).Hash
$expected = Join-Path $app ('ava-' + $digest.Substring(0,16) + '.ico')
$shell = New-Object -ComObject WScript.Shell
$explorer = New-Object -ComObject Shell.Application
if ([IO.Directory]::Exists($root)) { throw 'Fixture path already exists.' }
[void][IO.Directory]::CreateDirectory($desktop)
[void][IO.Directory]::CreateDirectory($version)
try {
    [IO.File]::WriteAllText($target, 'test placeholder')
    $fixture = $shell.CreateShortcut($shortcut)
    $fixture.TargetPath = $target
    $fixture.WorkingDirectory = $version
    $fixture.Description = 'Fixture'
    $fixture.Arguments = '--sample "two words"'
    $fixture.WindowStyle = 3
    $fixture.Save()
    [AvaIconTest]::SetTestId($shortcut, 'app.aibox.desktop.test')
    $before = Get-AiBoxShortcutInfo $shortcut $shell $explorer
    if ($before.AppId -ne 'app.aibox.desktop.test') { throw 'Fixture lacks a test grouping ID.' }
    $original = (Get-FileHash -LiteralPath $shortcut).Hash
    Set-AiBoxDesktopIcon $desktop $root
    if ([IO.File]::Exists($expected) -or (Get-FileHash -LiteralPath $shortcut).Hash -ne $original) {
        throw 'Preview changed the fixture.'
    }
    Set-AiBoxDesktopIcon $desktop $root -Apply
    $after = Get-AiBoxShortcutInfo $shortcut $shell $explorer
    if ($after.Icon -ne "$expected,0" -or (Get-FileHash -LiteralPath $expected).Hash -ne $digest) {
        throw 'Wrong icon installed.'
    }
    foreach ($field in 'Target','Arguments','WorkingDirectory','AppId','Description','Hotkey','WindowStyle') {
        if ($after.$field -cne $before.$field) { throw "Lost $field" }
    }
    $applied = (Get-FileHash -LiteralPath $shortcut).Hash
    Set-AiBoxDesktopIcon $desktop $root -Apply
    if ((Get-FileHash -LiteralPath $shortcut).Hash -ne $applied) { throw 'Repeat changed shortcut.' }
    [IO.File]::WriteAllText($expected, 'different')
    $refused = $false
    try { Set-AiBoxDesktopIcon $desktop $root -Apply } catch { $refused = $true }
    if (-not $refused -or [IO.File]::ReadAllText($expected) -ne 'different') { throw 'Icon collision was accepted.' }
    [IO.File]::Delete($expected)
    $fixture = $shell.CreateShortcut($shortcut)
    $fixture.TargetPath = Join-Path $version 'other.exe'
    $fixture.Save()
    $wrongTarget = (Get-FileHash -LiteralPath $shortcut).Hash
    $refused = $false
    try { Set-AiBoxDesktopIcon $desktop $root -Apply } catch { $refused = $true }
    if (-not $refused -or (Get-FileHash -LiteralPath $shortcut).Hash -ne $wrongTarget) { throw 'Wrong shortcut was changed.' }
    if ([IO.File]::ReadAllText($target) -ne 'test placeholder') { throw 'Executable changed.' }
    Write-Output 'PASS shortcut preview, grouping, launch settings, repeat, collision and target checks'
} finally {
    foreach ($file in $shortcut,$expected,$target) { [IO.File]::Delete($file) }
    foreach ($folder in $version,$app,(Join-Path $root 'Programs'),$desktop,$root) { [IO.Directory]::Delete($folder) }
}
