# Streams now-playing info (JSON lines) from Windows media controls; reads toggle/next/prev from stdin.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]

$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $null = $task.Wait(5000); $task.Result }

# Reflection does the COM cast that PowerShell's overload resolution refuses.
$asStream = [IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@([Windows.Storage.Streams.IInputStream]))

$NS = 'Windows.Media.Control.GlobalSystemMediaTransportControlsSession'
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ("${NS}Manager" -as [Type])
$stdin = New-Object IO.StreamReader([Console]::OpenStandardInput())
$pending = $stdin.ReadLineAsync()
$lastKey = $null; $artTries = 0; $lastArt = $null

while ($true) {
  try {
    $s = $mgr.GetSessions() | Where-Object { $_.SourceAppUserModelId -like '*Spotify*' } | Select-Object -First 1
    if (-not $s) { $s = $mgr.GetCurrentSession() }

    if ($pending.IsCompleted) {
      $cmd = $pending.Result
      if ($null -eq $cmd) { exit }
      if ($s) {
        switch ($cmd) {
          'toggle' { $null = Await ($s.TryTogglePlayPauseAsync()) ([bool]) }
          'next'   { $null = Await ($s.TrySkipNextAsync()) ([bool]) }
          'prev'   { $null = Await ($s.TrySkipPreviousAsync()) ([bool]) }
        }
      }
      $pending = $stdin.ReadLineAsync()
    }

    if (-not $s) { [Console]::Out.WriteLine('{"active":false}'); Start-Sleep -Milliseconds 600; continue }

    $p = Await ($s.TryGetMediaPropertiesAsync()) ("${NS}MediaProperties" -as [Type])
    $tl = $s.GetTimelineProperties()
    $key = "$($p.Title)|$($p.Artist)"
    # Spotify often publishes the new title before the new cover, so re-read the cover a few times after a change.
    if ($key -ne $lastKey) { $lastKey = $key; $artTries = 4 }
    $art = $null
    if ($artTries -gt 0 -and $p.Thumbnail) {
      $artTries--
      $rs = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
      $ms = New-Object IO.MemoryStream
      $asStream.Invoke($null, @($rs)).CopyTo($ms)
      $mime = if ($rs.ContentType) { $rs.ContentType } else { "image/png" }
      $data = "data:$mime;base64," + [Convert]::ToBase64String($ms.ToArray())
      if ($data -ne $lastArt) { $art = $data; $lastArt = $data }
    }

    $o = [ordered]@{
      active   = $true
      title    = $p.Title
      artist   = $p.Artist
      album    = $p.AlbumTitle
      status   = "$($s.GetPlaybackInfo().PlaybackStatus)"
      position = [math]::Round($tl.Position.TotalMilliseconds)
      duration = [math]::Round(($tl.EndTime - $tl.StartTime).TotalMilliseconds)
      updated  = $tl.LastUpdatedTime.ToUnixTimeMilliseconds()
      art      = $art
    }
    [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress))
  } catch {
    [Console]::Error.WriteLine($_.Exception.Message)
  }
  Start-Sleep -Milliseconds 400
}
