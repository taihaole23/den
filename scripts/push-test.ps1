<#
  push-test.ps1 - send ONE test ping to one phone through Expo's push service (Part A5).

  Run it yourself, from the repo root, in PowerShell:

    $env:EXPO_ACCESS_TOKEN = "<paste your Expo access token>"   # required: Enhanced Security is on (B6)
    .\scripts\push-test.ps1 -To "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"
    .\scripts\push-test.ps1 -To "ExponentPushToken[...]" -Image "https://picsum.photos/600/300"
    Remove-Item Env:EXPO_ACCESS_TOKEN                            # forget it when you're done

  The token after -To: open den. on the phone while signed in (with notifications allowed), then
  Supabase dashboard -> Table Editor -> push_tokens -> copy the "token" of your row. (Since step
  B1 the app saves it there; the old Settings "Push test" row is gone.)

  The Expo access token is read ONLY from $env:EXPO_ACCESS_TOKEN: never from a file, never
  printed. Setting it with $env: lasts only for this PowerShell window.

  Request format checked against Expo's "Send notifications with the Expo Push Service" page:
  POST https://exp.host/--/api/v2/push/send, JSON body, "Authorization: Bearer <token>" (needed
  since step B6 turned on Enhanced Security for Push; without it Expo answers 401 UNAUTHORIZED,
  which is also a quick way to check the switch is still on). channelId must be a channel that already
  exists on the phone ("status", made by src/lib/push.ts), or Android won't show the ping.

  Keep this file plain ASCII: Windows PowerShell 5.1 reads files without a BOM as ANSI.
#>

param(
  [Parameter(Mandatory = $true)]
  [string]$To,

  [string]$Image
)

$ErrorActionPreference = 'Stop'

if ($To -notmatch '^Expo(nent)?PushToken\[.+\]$') {
  Write-Error 'That does not look like an Expo push token. It should look like ExponentPushToken[...] (quote it).'
}

$message = [ordered]@{
  to        = $To
  title     = "Jordan's asleep."
  body      = 'Tiptoe mode.'
  channelId = 'status'
  data      = @{ userId = 'test' }
}
if ($Image) {
  # Android shows the image by itself; iOS would need a Notification Service Extension.
  $message.richContent = @{ image = $Image }
}

$headers = @{
  'Accept'          = 'application/json'
  'Accept-Encoding' = 'gzip, deflate'
}
if ($env:EXPO_ACCESS_TOKEN) {
  $headers['Authorization'] = "Bearer $($env:EXPO_ACCESS_TOKEN)"
} else {
  Write-Warning 'EXPO_ACCESS_TOKEN is not set: sending without it. That only works while Enhanced Security for Push is off.'
}

# Send the JSON as UTF-8 bytes, so PowerShell 5.1 doesn't re-encode the text.
$json = $message | ConvertTo-Json -Depth 5 -Compress
$bytes = [System.Text.Encoding]::UTF8.GetBytes($json)

try {
  $response = Invoke-RestMethod -Method Post -Uri 'https://exp.host/--/api/v2/push/send' `
    -Headers $headers -ContentType 'application/json' -Body $bytes
} catch {
  # A whole-request failure (e.g. 401 UNAUTHORIZED): print Expo's explanation, not our headers.
  Write-Host 'Expo refused the request:' -ForegroundColor Red
  if ($_.ErrorDetails -and $_.ErrorDetails.Message) { Write-Host $_.ErrorDetails.Message } else { Write-Host $_.Exception.Message }
  exit 1
}

# The ticket: status "ok" + an id means Expo accepted it (not that the phone got it yet).
# status "error" with details.error "DeviceNotRegistered" means that token is dead.
Write-Host 'Ticket:'
$response | ConvertTo-Json -Depth 6
