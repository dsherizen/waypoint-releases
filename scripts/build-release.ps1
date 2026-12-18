# build-release.ps1 -- build a SIGNED Waypoint installer.
#
#   .\scripts\build-release.ps1
#
# Same as `npm run waypoint:release`, but passes WAYPOINT_SIGN_THUMBPRINT to Tauri so
# both waypoint.exe and the NSIS installer are signed (tauri build --config merges it
# into bundle.windows). Output: installer\Waypoint-Setup.exe.
# The thumbprint never goes into tauri.conf.json, so the public copy carries none.

[CmdletBinding()]
param([string]$Thumbprint = $env:WAYPOINT_SIGN_THUMBPRINT)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if (-not $Thumbprint) { throw 'No WAYPOINT_SIGN_THUMBPRINT. Run scripts\new-signing-cert.ps1 -Do first.' }
if (-not (Test-Path "Cert:\CurrentUser\My\$Thumbprint")) { throw "Certificate $Thumbprint is not in Cert:\CurrentUser\My." }

$override = @{ bundle = @{ windows = @{
    certificateThumbprint = $Thumbprint
    digestAlgorithm       = 'sha256'
    timestampUrl          = 'http://timestamp.digicert.com'
} } } | ConvertTo-Json -Depth 5 -Compress
$cfg = Join-Path $env:TEMP 'waypoint-sign.json'
[IO.File]::WriteAllText($cfg, $override, (New-Object System.Text.UTF8Encoding($false)))

Push-Location (Join-Path $root 'apps\waypoint')
try {
    npx tauri build --config $cfg
    if ($LASTEXITCODE -ne 0) { throw "tauri build failed (exit $LASTEXITCODE)." }
} finally { Pop-Location; Remove-Item $cfg -ErrorAction SilentlyContinue }

Push-Location $root
try { node scripts/publish-installer.mjs; if ($LASTEXITCODE -ne 0) { throw 'publish-installer failed.' } } finally { Pop-Location }

$sig = Get-AuthenticodeSignature (Join-Path $root 'installer\Waypoint-Setup.exe')
if ($sig.SignerCertificate.Thumbprint -ne $Thumbprint) { throw 'The installer is not signed with the Waypoint certificate.' }
Write-Host "Signed by $($sig.SignerCertificate.Subject)  $Thumbprint" -ForegroundColor Green
