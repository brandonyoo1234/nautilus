$ErrorActionPreference = 'Stop'
$AppUrl = if ($env:NAUTILUS_URL) { $env:NAUTILUS_URL } else { 'https://nautilus-zeta-steel.vercel.app' }
$RelayUrl = if ($env:NAUTILUS_RELAY_URL) { $env:NAUTILUS_RELAY_URL } else { 'https://nautilus-local-relay.nautilus-local-relay.workers.dev' }
$InstallDir = if ($env:NAUTILUS_INSTALL_DIR) { $env:NAUTILUS_INSTALL_DIR } else { Join-Path $HOME '.nautilus' }
$RawBase = $AppUrl
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
Invoke-WebRequest "$RawBase/nautilus-companion.mjs" -OutFile (Join-Path $InstallDir 'nautilus-companion.mjs')
$Token = Read-Host 'Pairing token'
$Root = Read-Host 'Project folder'
if (Get-Command claude -ErrorAction SilentlyContinue) {
  $Agent = 'claude'
  Write-Host 'Found Claude Code; using your local Claude subscription.'
} elseif (Get-Command codex -ErrorAction SilentlyContinue) {
  $Agent = 'codex'
  Write-Host 'Found Codex CLI; using your local Codex subscription.'
} else {
  $Agent = Read-Host 'Agent command (claude/codex)'
  if (-not $Agent) { $Agent = 'claude' }
}
$envLines = @(
  "`$env:NAUTILUS_URL='$AppUrl'",
  "`$env:NAUTILUS_RELAY_URL='$RelayUrl'",
  "`$env:NAUTILUS_PAIRING_TOKEN='$Token'",
  "`$env:NAUTILUS_ROOT='$Root'",
  "`$env:NAUTILUS_AGENT='$Agent'",
  "node `"$(Join-Path $InstallDir 'nautilus-companion.mjs')`""
)
$envLines -join "`r`n" | Set-Content (Join-Path $InstallDir 'start.ps1')
Write-Host "Installed. Start it with: $InstallDir\start.ps1"
