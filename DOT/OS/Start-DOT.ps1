$ErrorActionPreference = "Stop"
$lan = Get-NetIPConfiguration | Where-Object IPv4DefaultGateway | Select-Object -First 1
$address = $lan.IPv4Address.IPAddress | Select-Object -First 1
if (!$address) { throw "No LAN address found" }
Write-Host "Download at http://${address}:48761/DOT-Setup.exe"
python "$PSScriptRoot/server.py" --bind $address
