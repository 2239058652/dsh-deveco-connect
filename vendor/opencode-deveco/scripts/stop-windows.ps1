# Stop the opencode-deveco proxy on Windows.
#
# The supervisor goes first: it restarts its child on exit, so killing only the
# proxy on the port would see it come back a second later.

param(
  [int]$Port = 17128
)

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir
$PidFile = Join-Path $ProjectRoot "proxy-daemon.pid"

$stopped = $false
$DaemonEntry = Join-Path $ProjectRoot "dist\daemon.js"
$ProxyEntry = Join-Path $ProjectRoot "dist\proxy.js"

function Test-PluginEntryProcess($Process, [string]$EntryPath) {
  if (-not $Process -or -not $Process.CommandLine) { return $false }
  return $Process.CommandLine.IndexOf($EntryPath, [StringComparison]::OrdinalIgnoreCase) -ge 0
}

function Stop-PluginEntry([int]$ProcessId, [string]$EntryPath, [string]$Label) {
  $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction SilentlyContinue
  if (-not (Test-PluginEntryProcess $processInfo $EntryPath)) { return $false }
  try {
    $result = Invoke-CimMethod -InputObject $processInfo -MethodName Terminate -ErrorAction Stop
    if ($result.ReturnValue -eq 0) {
      Write-Host "Stopped $Label (PID $ProcessId)."
      return $true
    }
  } catch {}
  return $false
}

if (Test-Path $PidFile) {
  $daemonPid = (Get-Content $PidFile -Raw -ErrorAction SilentlyContinue).Trim()
  if ($daemonPid -match '^\d+$') {
    $stopped = (Stop-PluginEntry ([int]$daemonPid) $DaemonEntry "supervisor") -or $stopped
  }
  Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
}

$conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
$proxyPids = @()
$daemonPids = @()
if ($conn) {
  foreach ($procId in ($conn.OwningProcess | Select-Object -Unique)) {
    $proxyInfo = Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction SilentlyContinue
    if (Test-PluginEntryProcess $proxyInfo $ProxyEntry) {
      $proxyPids += [int]$procId
      if ($proxyInfo.ParentProcessId -gt 0) {
        $parentInfo = Get-CimInstance Win32_Process -Filter "ProcessId=$($proxyInfo.ParentProcessId)" -ErrorAction SilentlyContinue
        if ((Test-PluginEntryProcess $parentInfo $DaemonEntry) -and $daemonPids -notcontains [int]$parentInfo.ProcessId) {
          $daemonPids += [int]$parentInfo.ProcessId
        }
      }
    }
  }
}
foreach ($daemonId in $daemonPids) {
  $stopped = (Stop-PluginEntry $daemonId $DaemonEntry "supervisor") -or $stopped
}
foreach ($proxyId in $proxyPids) {
  $stopped = (Stop-PluginEntry $proxyId $ProxyEntry "proxy") -or $stopped
}

if (-not $stopped) {
  Write-Host "Nothing belonging to this opencode-deveco project to stop on port $Port."
}
