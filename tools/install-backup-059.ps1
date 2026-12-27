# Run interactively on the private, always-on office PC. Only after a successful test run.
param([Parameter(Mandatory=$true)][string]$Config)
$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -CommandType Application).Source
$configFile = (Resolve-Path -LiteralPath $Config).Path
$scriptFile = Join-Path $PSScriptRoot 'backup-059.mjs'
if (!(Test-Path -LiteralPath $scriptFile -PathType Leaf)) { throw 'Missing backup program.' }
$task = 'VBC Member Care encrypted backup'
if (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue) { throw 'Task already installed. Review it in Task Scheduler.' }
$action = New-ScheduledTaskAction -Execute $node -Argument ('"{0}" --config "{1}"' -f $scriptFile,$configFile) -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -Daily -At 2am
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 6)
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Principal $principal
Write-Host 'Installed for the signed-in user at 02:00 PC time. Check the first completed run and off-site sync.'
