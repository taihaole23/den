<#
  Tests for backup-den.ps1 and schedule-backup.ps1. Pretend database tools, temporary folder: never
  touches the real database or your real backups. It adds a Windows task called "den test" and removes it.

  Run it:  powershell -ExecutionPolicy Bypass -File .\scripts\test-backup.ps1     every line should say PASS.
#>
$T = Join-Path ([IO.Path]::GetTempPath()) ('den-backup-test-' + [guid]::NewGuid())
$Out = "$T\out"
New-Item -ItemType Directory -Force $Out | Out-Null
$script:Failed = 0
function Test-That($Label, $Ok) {
  if ($Ok) { "PASS: $Label" } else { $script:Failed++; "FAIL: $Label" }
}

# Pretend pg_dump: finds --file=... and writes to it. Pretend pg_restore: lists the tables we look for.
Set-Content "$T\dump.ps1" 'foreach ($a in $args) { if ($a -like "--file=*") { Set-Content $a.Substring(7) "x" } }'
Set-Content "$T\dump.cmd" -Encoding ascii '@powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0dump.ps1" %*'
Set-Content "$T\bad.cmd" -Encoding ascii '@exit /b 1'
Set-Content "$T\list.cmd" -Encoding ascii '@echo 1; TABLE DATA public profiles postgres', '@echo 2; TABLE DATA auth users postgres'

# A pretend server, so "is the internet up?" has something to reach.
$server = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback, 0)
$server.Start()
$port = $server.LocalEndpoint.Port
$Password = ConvertTo-SecureString 'pretend-password' -AsPlainText -Force

function Save-Settings($Dump, $Port) {
  @{ PoolerHost = '127.0.0.1'; Port = $Port; User = 'u'; Password = $Password; Folder = $Out
     PgDump = "$T\$Dump"; PgRestore = "$T\list.cmd" } | Export-Clixml "$T\settings.xml"
}
function Reset-Files([hashtable]$Files) {
  Get-ChildItem $Out | Remove-Item
  foreach ($n in $Files.Keys) { Set-Content "$Out\$n" 'old'; (Get-Item "$Out\$n").LastWriteTime = $Files[$n] }
}
function Get-Names { @((Get-ChildItem $Out -File).Name) }
function Invoke-Backup { & "$PSScriptRoot\backup-den.ps1" -SettingsFile "$T\settings.xml" -Scheduled -NoPopup -WaitSeconds 0 *> $null }

$sunday = (Get-Date).Date.AddDays(-[int](Get-Date).DayOfWeek)
try {
  Save-Settings 'dump.cmd' $port
  Test-That 'the saved password is not readable in the settings file' (-not (Select-String -Path "$T\settings.xml" -Pattern 'pretend-password' -Quiet))

  Reset-Files @{ 'den-real-a.dump' = $sunday.AddMinutes(-5) }
  Invoke-Backup
  Test-That 'no backup since Sunday = makes one' ($LASTEXITCODE -eq 0 -and (Get-Names).Count -eq 2)
  Invoke-Backup
  Test-That 'already have one this week = does nothing' ($LASTEXITCODE -eq 0 -and (Get-Names).Count -eq 2)

  Reset-Files @{ 'den-real-new.dump' = (Get-Date); 'den-real-old.dump' = (Get-Date).AddDays(-8); 'den-mine.dump' = (Get-Date).AddDays(-30) }
  Invoke-Backup
  Test-That 'copies over 7 days old go, even on a quiet day' ((Get-Names) -notcontains 'den-real-old.dump')
  Test-That 'files it did not make are never touched' ((Get-Names) -contains 'den-mine.dump')

  Save-Settings 'bad.cmd' $port
  Reset-Files @{ 'den-real-old.dump' = (Get-Date).AddDays(-20) }
  Invoke-Backup
  Test-That 'a failed backup says so' ($LASTEXITCODE -eq 1)
  Test-That 'and never deletes the last good copy' (((Get-Names) -join ',') -eq 'den-real-old.dump')

  Save-Settings 'dump.cmd' 1
  Invoke-Backup
  Test-That 'no internet = tries another day, keeps the old copy' ($LASTEXITCODE -eq 2 -and ((Get-Names) -join ',') -eq 'den-real-old.dump')

  Reset-Files @{}
  & "$PSScriptRoot\schedule-backup.ps1" -PoolerHost '127.0.0.1' -Port $port -User u -Password $Password -Folder $Out `
    -PgDump "$T\dump.cmd" -PgRestore "$T\list.cmd" -SettingsFile "$T\s2.xml" -TaskName 'den test' *> $null
  Test-That 'setting it up makes a first backup' ((Get-Names).Count -eq 1)
  $task = Get-ScheduledTask -TaskName 'den test' -ErrorAction SilentlyContinue
  Test-That 'and adds the Windows task' ($null -ne $task)
  Test-That 'which catches up if the computer was off, and runs on battery' ($task.Settings.StartWhenAvailable -and -not $task.Settings.DisallowStartIfOnBatteries)
  Reset-Files @{}
  if ($task) {
    Start-ScheduledTask -TaskName 'den test'
    for ($i = 0; $i -lt 40 -and (Get-Names).Count -eq 0; $i++) { Start-Sleep -Milliseconds 500 }
    for ($i = 0; $i -lt 20 -and (Get-ScheduledTask -TaskName 'den test').State -eq 'Running'; $i++) { Start-Sleep -Milliseconds 500 }
  }
  Test-That 'Windows can run it by itself, start to finish' ((Get-Names) -like 'den-real-*.dump')
}
finally {
  $server.Stop()
  Unregister-ScheduledTask -TaskName 'den test' -Confirm:$false -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $T -Recurse -Force
}
if ($script:Failed) { "`n$($script:Failed) FAILED"; exit 1 } else { "`nAll good."; exit 0 }
