<#
  backup-den.ps1 - save a copy of the REAL database (den) to this computer.

  Every Sunday by itself:  set up once with .\scripts\schedule-backup.ps1 (see that file).
  Right now, by hand:      .\scripts\backup-den.ps1
  By hand, not set up yet: .\scripts\backup-den.ps1 -PoolerHost "<host>" -User "postgres.<project-ref>"
     Both values: supabase.com/dashboard -> den (not den-dev) -> Connect -> Session pooler.
     It asks for the database password with hidden typing. Right-click to paste.

  It only READS the database. It saves the app's tables and the logins, not the profile photos.
  Files go to <your user folder>\den-backups as den-real-<date>.dump. They hold real people's email
  addresses, so keep them on this computer and out of git.

  It deletes its own den-real-*.dump files once they're over 7 days old, because the privacy page
  promises that. It never touches any other file, and always keeps the newest good backup.

  -Scheduled is how Windows runs it, once a day: it only makes a backup if there's none since Sunday.
  Exit codes: 0 = fine, 1 = failed, 2 = no connection, will try again tomorrow.
  Test it: scripts\test-backup.ps1. Keep this file plain ASCII: Windows PowerShell 5.1 reads it as ANSI.
#>

param(
  [string]$PoolerHost,
  [string]$User,
  [int]$Port = 5432,
  [string]$Folder = (Join-Path $env:USERPROFILE 'den-backups'),
  [string]$PgDump = 'C:\Program Files\PostgreSQL\17\bin\pg_dump.exe',
  [string]$PgRestore = 'C:\Program Files\PostgreSQL\17\bin\pg_restore.exe',
  [securestring]$Password,
  [string]$SettingsFile = (Join-Path $env:LOCALAPPDATA 'den-backup\settings.xml'),
  [switch]$Scheduled,
  [switch]$NoPopup,
  [int]$WaitSeconds = 600
)

$KeepDays = 7

# Saved by schedule-backup.ps1. The password inside is encrypted by Windows for this account only.
if (-not $PoolerHost -and (Test-Path -LiteralPath $SettingsFile)) {
  $saved = Import-Clixml -LiteralPath $SettingsFile
  $PoolerHost = $saved.PoolerHost; $Port = $saved.Port; $User = $saved.User; $Password = $saved.Password
  $Folder = $saved.Folder; $PgDump = $saved.PgDump; $PgRestore = $saved.PgRestore
}

function Get-Backups { @(Get-ChildItem -LiteralPath $Folder -Filter 'den-real-*.dump' -File | Sort-Object LastWriteTime -Descending) }

function Write-Problem([string]$Text) {
  Write-Host $Text -ForegroundColor Red
  # Nobody sees a scheduled run's window, so say it in a pop-up (closes itself after 30 minutes).
  if ($Scheduled -and -not $NoPopup) { [void](New-Object -ComObject WScript.Shell).Popup($Text, 1800, 'den. backup', 48) }
}

function Remove-OldBackups {
  Get-Backups | Select-Object -Skip 1 | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) } |
    ForEach-Object { Remove-Item -LiteralPath $_.FullName; Write-Host "Deleted old backup: $($_.Name)" }
}

function Test-Server {
  $client = New-Object Net.Sockets.TcpClient
  try { return $client.ConnectAsync($PoolerHost, $Port).Wait(5000) } catch { return $false } finally { $client.Dispose() }
}

if (-not $PoolerHost -or -not $User) {
  Write-Problem 'Backup is not set up. See the top of scripts\backup-den.ps1.'
  exit 1
}
foreach ($tool in $PgDump, $PgRestore) {
  if (-not (Test-Path -LiteralPath $tool)) { Write-Problem "Backup FAILED: can't find $tool"; exit 1 }
}
if (-not (Test-Path -LiteralPath $Folder)) { New-Item -ItemType Directory -Path $Folder | Out-Null }

if ($Scheduled) {
  Remove-OldBackups
  $newest = Get-Backups | Select-Object -First 1
  $sunday = (Get-Date).Date.AddDays(-[int](Get-Date).DayOfWeek)
  if ($newest -and $newest.LastWriteTime -ge $sunday) { Write-Host 'Already backed up this week.'; exit 0 }

  # The Wi-Fi can take a moment after the computer wakes up.
  $giveUp = (Get-Date).AddSeconds($WaitSeconds)
  while (-not (Test-Server)) {
    if ((Get-Date) -ge $giveUp) {
      if (-not $newest -or $newest.LastWriteTime -lt (Get-Date).AddDays(-10)) {
        Write-Problem "den. hasn't been backed up for over 10 days: can't reach the database."
      }
      exit 2
    }
    Start-Sleep -Seconds 15
  }
}

if (-not $Password) { $Password = Read-Host 'Database password for den (right-click to paste)' -AsSecureString }
if ($Password.Length -lt 6) {
  # Ctrl+V in some terminals types one invisible character instead of pasting.
  Write-Problem "That was only $($Password.Length) character(s), so the paste didn't work. Run it again and right-click to paste."
  exit 1
}

# Written under another name until it's checked, so a half-finished file never counts as a backup.
$file = Join-Path $Folder ('den-real-{0}.dump' -f (Get-Date -Format 'yyyy-MM-dd-HHmmss'))
$partial = "$file.partial"
$ok = $false
try {
  $env:PGPASSWORD = (New-Object System.Net.NetworkCredential('', $Password)).Password
  $env:PGSSLMODE = 'require'
  $env:PGCONNECT_TIMEOUT = '15'
  & $PgDump --host=$PoolerHost --port=$Port --username=$User --dbname=postgres --no-password `
    --format=custom --schema=public --schema=private --schema=auth "--file=$partial"
  if ($LASTEXITCODE -eq 0) {
    # Open the file again and look for real tables, so an empty or broken file isn't trusted.
    $list = & $PgRestore --list $partial
    $ok = ($LASTEXITCODE -eq 0) -and
      [bool]($list -match 'TABLE DATA public profiles') -and [bool]($list -match 'TABLE DATA auth users')
  }
}
finally {
  Remove-Item Env:PGPASSWORD, Env:PGSSLMODE, Env:PGCONNECT_TIMEOUT -ErrorAction SilentlyContinue
  if ($ok) { Move-Item -LiteralPath $partial -Destination $file }
  elseif (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial }
}

if (-not $ok) {
  Write-Problem 'den. backup FAILED. Your older backups are untouched. To see why, run .\scripts\backup-den.ps1 in the project folder.'
  exit 1
}
Write-Host "Backup saved and checked: $file" -ForegroundColor Green
Remove-OldBackups
exit 0
