$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$async = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Length -eq 1 -and $_.IsGenericMethod -and $_.GetGenericArguments().Length -eq 1
} | Select-Object -First 1
function Read-Operation($operation,[type]$type) {
  $task = $async.MakeGenericMethod($type).Invoke($null,@($operation))
  if (!$task.Wait(5000)) {throw 'Media timeout'}
  $task.GetAwaiter().GetResult()
}
function Read-Thumbnail($ref) {
  if (!$ref) {return ''}
  $stream = Read-Operation $ref.OpenReadAsync() ([Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime])
  $inputStream = ([System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStream' -and $_.GetParameters().Length -eq 1 }).Invoke($null,@($stream))
  try {
    if (!$inputStream.Length -or $inputStream.Length -gt 5242880) {return ''}
    $memory = [System.IO.MemoryStream]::new()
    try {
      $inputStream.CopyTo($memory)
      [Convert]::ToBase64String($memory.ToArray())
    } finally { $memory.Dispose() }
  } finally { $inputStream.Dispose() }
}
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$manager = Read-Operation $managerType::RequestAsync() $managerType
$source = $env:OVERLAY_PLAYER
if (!$source) {
  $names = @($manager.GetSessions() | ForEach-Object { $_.SourceAppUserModelId } | Sort-Object -Unique)
  [Console]::WriteLine((ConvertTo-Json -InputObject $names -Compress))
  exit
}
function Get-PlayerSession {
  $current = $manager.GetCurrentSession()
  $follow = $source -eq '@windows:current'
  $fallback = $null
  $privatePlaying = $null
  foreach ($candidate in (@($current) + @($manager.GetSessions()))) {
    if (!$candidate) { continue }
    try {
      $id = $candidate.SourceAppUserModelId
      if (!$follow -and $id -ne $source) { continue }
      $playing = $candidate.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing'
    } catch { continue }
    if ($playing) {
      if ($id -notmatch 'spotify') { return $candidate }
      if (!$privatePlaying) { $privatePlaying = $candidate }
    }
    if (!$fallback) { $fallback = $candidate }
  }
  if ($privatePlaying) { return $privatePlaying }
  return $fallback
}
$prev = ''
$lastImage = ''
$tick = 0
while ($true) {
  $out = @{}
  try {
    $s = Get-PlayerSession
    if ($s) {
      $props = Read-Operation $s.TryGetMediaPropertiesAsync() ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime])
      $timeline = $s.GetTimelineProperties()
      $playing = $s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing'
      $out.source = [string]$s.SourceAppUserModelId
      $key = @($out.source,$props.Title,$props.Artist,$props.AlbumTitle) -join [char]31
      if ($prev -ne $key -or $tick % 5 -eq 0 -or !$lastImage) {
        $image = ''
        try { $image = Read-Thumbnail $props.Thumbnail } catch {}
        if ($prev -ne $key -or $image -ne $lastImage) { $out.cover = [string]$image }
        $lastImage = $image
      }
      $prev = $key
      $out.title = [string]$props.Title
      $out.artist = [string]$props.Artist
      $out.album = [string]$props.AlbumTitle
      $out.playing = $playing
      $out.duration = $timeline.EndTime.TotalMilliseconds
      $out.position = $timeline.Position.TotalMilliseconds
      if ($playing -and $timeline.LastUpdatedTime.Year -gt 2000) {
        $out.position += [Math]::Max(0.0,([DateTimeOffset]::Now - $timeline.LastUpdatedTime).TotalMilliseconds)
      }
    } else { $prev = ''; $lastImage = '' }
  } catch { $out = @{error=$true}; $prev = '' }
  [Console]::WriteLine((ConvertTo-Json -InputObject $out -Compress))
  $tick++
  Start-Sleep -Milliseconds 850
}
