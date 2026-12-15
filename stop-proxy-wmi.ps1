# dsh-connect-deveco — cross-integrity-level fallback stop.
#
# The repo's stop-windows.ps1 uses Stop-Process / taskkill, which fail with
# "Access is denied" when the proxy was started elevated (High integrity) while
# DSH's plugin shell runs at Medium integrity. WMI's Win32_Process.Terminate()
# executes through the WMI service (SYSTEM) and succeeds across integrity
# levels. Process command lines are checked against this package's exact entry
# paths before termination, so an unrelated process on the port is untouched.
#
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File stop-proxy-wmi.ps1 -Port 17128 -ProjectRoot <path>
param(
  [int]$Port = 17128,
  [string]$ProjectRoot = '',
  [int]$WaitForProxySeconds = 0,
  [string]$GenerationFile = '',
  [string]$GenerationToken = ''
)

$ErrorActionPreference = 'Continue'
$myPid = $PID
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $ProjectRoot) { $ProjectRoot = Join-Path $scriptDir 'vendor\opencode-deveco' }
$ProjectRoot = [IO.Path]::GetFullPath($ProjectRoot)
$daemonEntry = Join-Path $ProjectRoot 'dist\daemon.js'
$proxyEntry = Join-Path $ProjectRoot 'dist\proxy.js'

function Test-PluginEntryProcess($Process, [string]$EntryPath) {
  if (-not $Process -or -not $Process.CommandLine) { return $false }
  return $Process.CommandLine.IndexOf($EntryPath, [StringComparison]::OrdinalIgnoreCase) -ge 0
}

function Test-LifecycleGeneration {
  if (-not $GenerationFile -and -not $GenerationToken) { return $true }
  if (-not $GenerationFile -or -not $GenerationToken) { return $false }
  try {
    return (Get-Content -LiteralPath $GenerationFile -Raw -ErrorAction Stop).Trim() -ceq $GenerationToken
  } catch {
    return $false
  }
}

if (-not (Test-LifecycleGeneration)) { exit 0 }

function Get-ListenerPids([int]$p) {
  $pids = @()
  try {
    $conns = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
    if ($conns) {
      foreach ($c in $conns) {
        $owner = [int]$c.OwningProcess
        if ($owner -gt 0 -and $owner -ne $myPid -and $pids -notcontains $owner) {
          $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId=$owner" -ErrorAction SilentlyContinue
          if (Test-PluginEntryProcess $processInfo $proxyEntry) { $pids += $owner }
        }
      }
    }
  } catch {}
  return $pids
}

$proxyTargets = @(Get-ListenerPids $Port)
if ($WaitForProxySeconds -gt 0) {
  $deadline = [DateTime]::UtcNow.AddSeconds($WaitForProxySeconds)
  while ($proxyTargets.Count -eq 0 -and [DateTime]::UtcNow -lt $deadline) {
    if (-not (Test-LifecycleGeneration)) { exit 0 }
    Start-Sleep -Milliseconds 250
    if (-not (Test-LifecycleGeneration)) { exit 0 }
    $proxyTargets = @(Get-ListenerPids $Port)
  }
}
$targets = @()
$expectedEntries = @{}

# Stop a still-running legacy supervisor only when its command line identifies
# this package's own dist/daemon.js entry point.
$pidFile = Join-Path $ProjectRoot 'proxy-daemon.pid'
if (Test-Path $pidFile) {
  $raw = (Get-Content $pidFile -Raw -ErrorAction SilentlyContinue).Trim()
  if ($raw -match '^\d+$') {
    $dp = [int]$raw
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId=$dp" -ErrorAction SilentlyContinue
    if ($dp -ne $myPid -and (Test-PluginEntryProcess $processInfo $daemonEntry) -and $targets -notcontains $dp) {
      $targets += $dp
      $expectedEntries[$dp] = $daemonEntry
    }
  }
  Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}

# If the legacy pid file is absent, identify a supervisor only through the
# parent process of a verified proxy entry point.
foreach ($lp in $proxyTargets) {
  $proxyProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$lp" -ErrorAction SilentlyContinue
  if ($proxyProcess -and $proxyProcess.ParentProcessId -gt 0) {
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($proxyProcess.ParentProcessId)" -ErrorAction SilentlyContinue
    if ((Test-PluginEntryProcess $parent $daemonEntry) -and $targets -notcontains [int]$parent.ProcessId) {
      $targets += [int]$parent.ProcessId
      $expectedEntries[[int]$parent.ProcessId] = $daemonEntry
    }
  }
}
foreach ($lp in $proxyTargets) {
  if ($targets -notcontains $lp) { $targets += $lp }
  $expectedEntries[[int]$lp] = $proxyEntry
}

$stopped = $false
foreach ($pidToKill in $targets) {
  if (-not (Test-LifecycleGeneration)) { exit 0 }
  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$pidToKill" -ErrorAction SilentlyContinue
  if (-not $p) { continue }
  $expectedEntry = $expectedEntries[[int]$pidToKill]
  if (-not $expectedEntry -or -not (Test-PluginEntryProcess $p $expectedEntry)) { continue }
  if (-not (Test-LifecycleGeneration)) { exit 0 }
  try {
    $r = Invoke-CimMethod -InputObject $p -MethodName Terminate -ErrorAction Stop
    if ($r.ReturnValue -eq 0) {
      Write-Output "WMI-terminated PID $pidToKill ($($p.Name))."
      $stopped = $true
    } else {
      Write-Output "WMI Terminate PID $pidToKill returned $($r.ReturnValue)."
    }
  } catch {
    Write-Output "WMI Terminate PID $pidToKill failed: $($_.Exception.Message)"
  }
}

Start-Sleep -Milliseconds 600
$remaining = Get-ListenerPids $Port
if ($remaining.Count -gt 0) {
  Write-Output "Port $Port still listening (PID(s): $($remaining -join ', '))."
  exit 1
}
if (-not $stopped) {
  Write-Output "Nothing to stop (no listener on port $Port)."
} else {
  Write-Output "Port $Port is now free."
}
exit 0
