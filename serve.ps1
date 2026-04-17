$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 8080)
$listener.Start()

Write-Host "Nepal In You Radio is available at http://localhost:8080/"

$contentTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css" = "text/css; charset=utf-8"
  ".js" = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".webmanifest" = "application/manifest+json; charset=utf-8"
}

function ConvertTo-Base64Url {
  param([byte[]]$Bytes)

  [Convert]::ToBase64String($Bytes).TrimEnd("=").Replace("+", "-").Replace("/", "_")
}

function ConvertTo-JsonBytes {
  param([object]$Value)

  [System.Text.Encoding]::UTF8.GetBytes(($Value | ConvertTo-Json -Depth 10 -Compress))
}

function Read-EnvFile {
  param([string]$Path)

  $map = @{}
  if (-not (Test-Path $Path)) {
    return $map
  }

  foreach ($line in [System.IO.File]::ReadAllLines($Path)) {
    if ([string]::IsNullOrWhiteSpace($line) -or $line.TrimStart().StartsWith("#")) {
      continue
    }

    $pair = $line -split "=", 2
    if ($pair.Length -ne 2) {
      continue
    }

    $key = $pair[0].Trim()
    $value = $pair[1].Trim().Trim('"')
    $map[$key] = $value
  }

  return $map
}

function Get-ConfigValue {
  param(
    [hashtable]$EnvMap,
    [string]$Name,
    [string]$Default = ""
  )

  $processValue = [Environment]::GetEnvironmentVariable($Name)
  if (-not [string]::IsNullOrWhiteSpace($processValue)) {
    return $processValue
  }

  if ($EnvMap.ContainsKey($Name)) {
    return $EnvMap[$Name]
  }

  return $Default
}

function New-LiveKitToken {
  param(
    [string]$ApiKey,
    [string]$ApiSecret,
    [string]$RoomName,
    [string]$Identity,
    [string]$ParticipantName,
    [string]$Role,
    [int]$TtlSeconds
  )

  $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  $isHost = $Role -eq "host"

  $header = @{
    alg = "HS256"
    typ = "JWT"
  }

  $payload = @{
    iss = $ApiKey
    sub = $Identity
    nbf = $now
    exp = $now + $TtlSeconds
    name = $ParticipantName
    metadata = ""
    video = @{
      room = $RoomName
      roomJoin = $true
      canSubscribe = $true
      canPublish = $true
      canPublishData = $true
      canUpdateOwnMetadata = $true
      roomAdmin = $isHost
    }
  }

  $encodedHeader = ConvertTo-Base64Url (ConvertTo-JsonBytes $header)
  $encodedPayload = ConvertTo-Base64Url (ConvertTo-JsonBytes $payload)
  $unsigned = "$encodedHeader.$encodedPayload"

  $hmac = [System.Security.Cryptography.HMACSHA256]::new([System.Text.Encoding]::UTF8.GetBytes($ApiSecret))
  try {
    $signatureBytes = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($unsigned))
  }
  finally {
    $hmac.Dispose()
  }

  $signature = ConvertTo-Base64Url $signatureBytes
  return "$unsigned.$signature"
}

function Send-Response {
  param(
    [System.Net.Sockets.NetworkStream]$Stream,
    [int]$StatusCode,
    [string]$StatusText,
    [byte[]]$Body,
    [string]$ContentType = "text/plain; charset=utf-8"
  )

  $header = @(
    "HTTP/1.1 $StatusCode $StatusText"
    "Content-Type: $ContentType"
    "Content-Length: $($Body.Length)"
    "Access-Control-Allow-Origin: *"
    "Connection: close"
    ""
    ""
  ) -join "`r`n"

  $headerBytes = [System.Text.Encoding]::UTF8.GetBytes($header)
  $Stream.Write($headerBytes, 0, $headerBytes.Length)
  $Stream.Write($Body, 0, $Body.Length)
}

function Send-Json {
  param(
    [System.Net.Sockets.NetworkStream]$Stream,
    [int]$StatusCode,
    [string]$StatusText,
    [object]$Payload
  )

  $body = [System.Text.Encoding]::UTF8.GetBytes(($Payload | ConvertTo-Json -Depth 10 -Compress))
  Send-Response -Stream $Stream -StatusCode $StatusCode -StatusText $StatusText -Body $body -ContentType "application/json; charset=utf-8"
}

$envMap = Read-EnvFile (Join-Path $root ".env.local")

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    $stream = $null
    $reader = $null

    try {
      $stream = $client.GetStream()
      $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
      $requestLine = $reader.ReadLine()

      if ([string]::IsNullOrWhiteSpace($requestLine)) {
        continue
      }

      while (($line = $reader.ReadLine()) -ne "") {
        if ($null -eq $line) { break }
      }

      $parts = $requestLine.Split(" ")
      $method = if ($parts.Length -ge 1) { $parts[0].ToUpperInvariant() } else { "GET" }
      $requestPath = if ($parts.Length -ge 2) { $parts[1] } else { "/" }
      $uri = [Uri]("http://localhost:8080$requestPath")
      $relativePath = $uri.AbsolutePath.TrimStart("/")

      if ($method -eq "OPTIONS") {
        Send-Response -Stream $stream -StatusCode 204 -StatusText "No Content" -Body ([byte[]]@())
        continue
      }

      if ($uri.AbsolutePath -eq "/api/health") {
        Send-Json -Stream $stream -StatusCode 200 -StatusText "OK" -Payload @{
          ok = $true
          brand = (Get-ConfigValue -EnvMap $envMap -Name "APP_BRAND_NAME" -Default "Nepal In You")
          livekitConfigured = [bool](Get-ConfigValue -EnvMap $envMap -Name "LIVEKIT_API_KEY")
        }
        continue
      }

      if ($uri.AbsolutePath -eq "/api/livekit-token") {
        $query = [System.Web.HttpUtility]::ParseQueryString($uri.Query)
        $room = $query["room"]
        $name = $query["name"]
        $role = $query["role"]

        if ([string]::IsNullOrWhiteSpace($room) -or [string]::IsNullOrWhiteSpace($name)) {
          Send-Json -Stream $stream -StatusCode 400 -StatusText "Bad Request" -Payload @{
            error = "Missing room or name query parameter."
          }
          continue
        }

        $apiKey = Get-ConfigValue -EnvMap $envMap -Name "LIVEKIT_API_KEY"
        $apiSecret = Get-ConfigValue -EnvMap $envMap -Name "LIVEKIT_API_SECRET"
        $livekitUrl = Get-ConfigValue -EnvMap $envMap -Name "LIVEKIT_URL"
        $ttlValue = Get-ConfigValue -EnvMap $envMap -Name "GUEST_TOKEN_TTL_SECONDS" -Default "1800"
        $ttlSeconds = 1800
        [void][int]::TryParse($ttlValue, [ref]$ttlSeconds)

        if ([string]::IsNullOrWhiteSpace($apiKey) -or [string]::IsNullOrWhiteSpace($apiSecret) -or [string]::IsNullOrWhiteSpace($livekitUrl)) {
          Send-Json -Stream $stream -StatusCode 500 -StatusText "Server Error" -Payload @{
            error = "LiveKit is not configured. Add LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET to .env.local."
          }
          continue
        }

        $normalizedRole = if ($role -eq "host") { "host" } else { "guest" }
        $identityBase = ($name.Trim().ToLowerInvariant() -replace "[^a-z0-9]+", "-").Trim("-")
        if ([string]::IsNullOrWhiteSpace($identityBase)) {
          $identityBase = "participant"
        }

        $identity = "$normalizedRole-$identityBase-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"
        $token = New-LiveKitToken -ApiKey $apiKey -ApiSecret $apiSecret -RoomName $room -Identity $identity -ParticipantName $name.Trim() -Role $normalizedRole -TtlSeconds $ttlSeconds

        Send-Json -Stream $stream -StatusCode 200 -StatusText "OK" -Payload @{
          token = $token
          url = $livekitUrl
          room = $room
          identity = $identity
          name = $name.Trim()
          role = $normalizedRole
        }
        continue
      }

      if ([string]::IsNullOrWhiteSpace($relativePath)) {
        $relativePath = "index.html"
      }

      $safePath = [System.IO.Path]::GetFullPath((Join-Path $root $relativePath))
      if (-not $safePath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $safePath)) {
        $body = [System.Text.Encoding]::UTF8.GetBytes("Not Found")
        Send-Response -Stream $stream -StatusCode 404 -StatusText "Not Found" -Body $body
        continue
      }

      $extension = [System.IO.Path]::GetExtension($safePath).ToLowerInvariant()
      $contentType = $contentTypes[$extension]
      if (-not $contentType) {
        $contentType = "application/octet-stream"
      }

      $bytes = [System.IO.File]::ReadAllBytes($safePath)
      Send-Response -Stream $stream -StatusCode 200 -StatusText "OK" -Body $bytes -ContentType $contentType
    }
    finally {
      if ($reader) { $reader.Dispose() }
      if ($stream) { $stream.Dispose() }
      $client.Close()
    }
  }
}
finally {
  $listener.Stop()
}
