param([ValidateSet("worker","service")][string]$Role="worker")
$ErrorActionPreference="Stop"
$runtime=Join-Path $PSScriptRoot ".venv/Scripts/python.exe"
if (!(Test-Path $runtime)) {
    python -m venv (Join-Path $PSScriptRoot ".venv")
    if ($LASTEXITCODE) { throw "Could not create DOT Python environment." }
}
& $runtime -m pip install --disable-pip-version-check -r (Join-Path $PSScriptRoot "requirements.txt")
if ($LASTEXITCODE) { throw "Voice dependency installation failed." }
if ($Role -eq "worker") {
    & $runtime (Join-Path $PSScriptRoot "voice_worker.py") start
} else {
    & $runtime (Join-Path $PSScriptRoot "voice_service.py")
}
exit $LASTEXITCODE
