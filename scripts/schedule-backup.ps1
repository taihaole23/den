<#
  schedule-backup.ps1 - set up the automatic backup of the REAL database (den). Run it once:

    .\scripts\schedule-backup.ps1 -PoolerHost "<host>" -User "postgres.<project-ref>"

  Both values: supabase.com/dashboard -> den (not den-dev) -> Connect -> Session pooler.
  It asks for the database password (right-click to paste), makes a backup to prove it works, and only then:
    - saves the password on this computer, encrypted by Windows so only your account can open it
      (<your user folder>\AppData\Local\den-backup\settings.xml)
    - adds a Windows task called "den backup". It checks once a day, and backs up if there's none since Sunday.

  Run it again if you reset the database password, or move or rename the project folder.
  To stop it:  Unregister-ScheduledTask "den backup"   then delete that den-backup folder.

  Keep this file plain ASCII: Windows PowerShell 5.1 reads files without a BOM as ANSI.
#>

param(
  [Parameter(Mandatory = $true)][string]$PoolerHost,
  [Parameter(Mandatory = $true)][string]$User,
  [int]$Port = 5432,
  [string]$Folder = (Join-Path $env:USERPROFILE 'den-backups'),
  [string]$PgDump = 'C:\Program Files\PostgreSQL\17\bin\pg_dump.exe',
  [string]$PgRestore = 'C:\Program Files\PostgreSQL\17\bin\pg_restore.exe',
  [securestring]$Password,
  [string]$SettingsFile = (Join-Path $env:LOCALAPPDATA 'den-backup\settings.xml'),
  [string]$TaskName = 'den backup'
)

$ErrorActionPreference = 'Stop'
$backup = Join-Path $PSScriptRoot 'backup-den.ps1'
if (-not $Password) { $Password = Read-Host 'Database password for den (right-click to paste)' -AsSecureString }

& $backup -PoolerHost $PoolerHost -User $User -Port $Port -Folder $Folder -PgDump $PgDump -PgRestore $PgRestore -Password $Password
if ($LASTEXITCODE -ne 0) { Write-Host 'Nothing was set up, because that backup did not work.' -ForegroundColor Red; exit 1 }

New-Item -ItemType Directory -Force -Path (Split-Path $SettingsFile) | Out-Null
@{ PoolerHost = $PoolerHost; Port = $Port; User = $User; Password = $Password; Folder = $Folder
   PgDump = $PgDump; PgRestore = $PgRestore } | Export-Clixml -LiteralPath $SettingsFile

$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument (
  '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}" -Scheduled -SettingsFile "{1}"' -f $backup, $SettingsFile)
# Just after midnight. If the computer is off or asleep then, StartWhenAvailable runs it soon after it's back on.
$trigger = New-ScheduledTaskTrigger -Daily -At '00:05'
$options = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $options -Force `
  -Description 'Weekly copy of the den. database (scripts\backup-den.ps1)' | Out-Null

Write-Host "All set. den. backs itself up every Sunday, or the next day this computer is on." -ForegroundColor Green
exit 0
