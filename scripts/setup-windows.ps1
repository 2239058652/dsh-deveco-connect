# ---------------------------------------------------------------------------
# One-time setup for dsh-connect-deveco on Windows.
#
# Run in PowerShell from anywhere:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup-windows.ps1
#
# Checks the vendored proxy's runtime dependency without starting the proxy,
# installing dependencies, or creating a Windows Startup entry.
#
# The plugin registers the `deveco` LLM route itself, so no environment variable
# and no profile edit is needed. Do NOT add a `deveco:` block to your own
# llm-pi-ai config: the route would be registered twice and DSH fails to start.
# This script does NOT touch Huawei credentials.
# ---------------------------------------------------------------------------

$ErrorActionPreference = "Stop"
$PluginDir = Split-Path -Parent $PSScriptRoot
$ProxyDir  = Join-Path $PluginDir "vendor\opencode-deveco"

Write-Host "== dsh-connect-deveco setup =="

# Runtime dependency for the vendored proxy (dist/env-fetch.js imports undici).
if (Test-Path (Join-Path $ProxyDir "node_modules\undici")) {
  Write-Host "undici is present in the vendored runtime."
} else {
  Write-Error "undici is missing. Restore the vendored runtime, or explicitly install dependencies in '$ProxyDir' with pnpm install --prod."
  exit 1
}

# Report an old launcher; do not create or delete Startup files.
$Startup = [Environment]::GetFolderPath("Startup")
$Vbs = Join-Path $Startup "DevEcoProxy.vbs"
if (Test-Path $Vbs) {
  Write-Warning "An old auto-start entry exists: $Vbs. Review and remove it from shell:startup if you want manual start only."
}

Write-Host ""
Write-Host "Setup complete. Next steps:"
Write-Host "  1) Install/enable this bundle plugin in DSH, then restart DSH."
Write-Host "  2) Refresh the Web GUI (F5). The model list appears after a proxy refresh."
Write-Host "  3) In Hub -> DevEco or Settings -> DevEco Code, click Start, then Login."
Write-Host "  The proxy stays off until manually started and stops on normal DSH shutdown."
