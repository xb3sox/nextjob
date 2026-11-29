# Registers a Task Scheduler entry that starts the shared runner (keep-alive
# and supervisor) at logon, for the current user, without admin rights.
# The OWNER runs this once, after install.sh:
#   powershell -ExecutionPolicy Bypass -File tooling\ci-runner\install-task.ps1
# Remove it again with:  ... install-task.ps1 -Remove
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$name = 'agent-ci-runner'

if ($Remove) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host ("Removed task $name. Stop the running runner with: bash '" + (Join-Path $env:LOCALAPPDATA 'agent-ci\bin\stop.sh') + "'")
  return
}

$bash = Join-Path ${env:ProgramFiles} 'Git\bin\bash.exe'
if (-not (Test-Path $bash)) { throw "Git Bash not found at $bash" }
$start = Join-Path $env:LOCALAPPDATA 'agent-ci\bin\start.sh'
if (-not (Test-Path $start)) { throw "Run tooling/ci-runner/install.sh first ($start is missing)" }
$startUnix = '/' + ($start -replace '^([A-Za-z]):', '$1').Replace('\', '/')
$startUnix = $startUnix.Substring(0, 2).ToLower() + $startUnix.Substring(2)

# -l loads the login profile so gh and wsl.exe are on PATH; hidden window.
# Paths go into single-quoted PowerShell strings, so double any apostrophe.
$q = { param($s) "'" + $s.Replace("'", "''") + "'" }
$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -WindowStyle Hidden -Command `"& $(& $q $bash) -l $(& $q $startUnix)`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew `
  -RestartCount 255 -RestartInterval (New-TimeSpan -Minutes 1)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
  -Principal $principal -Force | Out-Null
Write-Host "Registered task $name (runs $startUnix at logon). Start it now with: Start-ScheduledTask $name"
