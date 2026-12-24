<#
  backup-den.ps1 - save a copy of the REAL database (den) to this computer. Run it once a week.

    .\scripts\backup-den.ps1 -PoolerHost "aws-0-us-east-2.pooler.supabase.com" -User "postgres.<project-ref>"

  Both values: supabase.com/dashboard -> den (not den-dev) -> Connect -> Session pooler.
  It asks for the database password with hidden typing, and never saves or prints it.

  It only READS the database. It saves the app's tables and the logins, not the profile photos.
  Files go to <your user folder>\den-backups as den-real-<date>.dump. They hold real people's email
  addresses, so keep them on this computer and out of git.

  After a good backup, it deletes den-real-*.dump files older than 7 days, because the privacy page
  promises that. It never touches any other file, and deletes nothing if the new backup failed.

  Keep this file plain ASCII: Windows PowerShell 5.1 reads files without a BOM as ANSI.
#>

param(
  [Parameter(Mandatory = $true)][string]$PoolerHost,
  [Parameter(Mandatory = $true)][string]$User,
  [string]$Folder = (Join-Path $env:USERPROFILE 'den-backups'),
  [string]$PgDump = 'C:\Program Files\PostgreSQL\17\bin\pg_dump.exe',
  [string]$PgRestore = 'C:\Program Files\PostgreSQL\17\bin\pg_restore.exe',
  [securestring]$Password
)

$KeepDays = 7

foreach ($tool in $PgDump, $PgRestore) {
  if (-not (Test-Path -LiteralPath $tool)) { Write-Host "Can't find $tool" -ForegroundColor Red; exit 1 }
}
if (-not $Password) { $Password = Read-Host 'Database password for den (typing is hidden)' -AsSecureString }
if (-not (Test-Path -LiteralPath $Folder)) { New-Item -ItemType Directory -Path $Folder | Out-Null }

$file = Join-Path $Folder ('den-real-{0}.dump' -f (Get-Date -Format 'yyyy-MM-dd-HHmmss'))
$ok = $false
try {
  $env:PGPASSWORD = (New-Object System.Net.NetworkCredential('', $Password)).Password
  $env:PGSSLMODE = 'require'
  $env:PGCONNECT_TIMEOUT = '15'
  & $PgDump --host=$PoolerHost --port=5432 --username=$User --dbname=postgres --no-password `
    --format=custom --schema=public --schema=private --schema=auth --file=$file
  if ($LASTEXITCODE -eq 0) {
    # Open the file again and look for real tables, so an empty or broken file isn't trusted.
    $list = & $PgRestore --list $file
    $ok = ($LASTEXITCODE -eq 0) -and
      [bool]($list -match 'TABLE DATA public profiles') -and [bool]($list -match 'TABLE DATA auth users')
  }
}
finally {
  Remove-Item Env:PGPASSWORD, Env:PGSSLMODE, Env:PGCONNECT_TIMEOUT -ErrorAction SilentlyContinue
}

if (-not $ok) {
  # Clear away this run's own half-finished file, so it can't be mistaken for a backup.
  if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
  Write-Host 'Backup FAILED. Your older backups are untouched. The message above says why.' -ForegroundColor Red
  exit 1
}
Write-Host "Backup saved and checked: $file" -ForegroundColor Green

Get-ChildItem -LiteralPath $Folder -Filter 'den-real-*.dump' -File |
  Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) } |
  ForEach-Object { Remove-Item -LiteralPath $_.FullName; Write-Host "Deleted old backup: $($_.Name)" }
exit 0
