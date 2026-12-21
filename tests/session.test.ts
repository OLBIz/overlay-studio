import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { expect, it } from "vitest";

it.skipIf(process.platform !== "win32")(
  "chooses a playing broadcast-compatible session ahead of a private Spotify session",
  () => {
    // Load the selector without starting the WinRT polling loop.
    const script = String.raw`
$ErrorActionPreference = 'Stop'
$tokens = $errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile(
  (Join-Path (Get-Location) 'providers/session.ps1'), [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw $errors[0] }
$selector = $ast.Find({
  param($node)
  $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
    $node.Name -eq 'Get-PlayerSession'
}, $true)
. ([scriptblock]::Create($selector.Extent.Text))
function New-Session($id, $status) {
  $session = [pscustomobject]@{SourceAppUserModelId=$id; Status=$status}
  $session | Add-Member ScriptMethod GetPlaybackInfo {
    [pscustomobject]@{PlaybackStatus=$this.Status}
  } -PassThru
}
$spotify = New-Session 'Spotify.exe' 'Playing'
$yandex = New-Session 'YandexMusic.exe' 'Playing'
$manager = [pscustomobject]@{Active=$spotify; Sessions=@($spotify,$yandex)}
$manager | Add-Member ScriptMethod GetCurrentSession {$this.Active}
$manager | Add-Member ScriptMethod GetSessions {$this.Sessions}
$source = '@windows:current'
(Get-PlayerSession).SourceAppUserModelId
$yandex.Status = 'Paused'
(Get-PlayerSession).SourceAppUserModelId
$source = 'YandexMusic.exe'
(Get-PlayerSession).SourceAppUserModelId
`;
    const shell = join(
      process.env.SystemRoot ?? "C:\\Windows",
      "System32/WindowsPowerShell/v1.0/powershell.exe",
    );
    const selected = execFileSync(shell, ["-NoProfile", "-Command", script], {
      encoding: "utf8",
      windowsHide: true,
    })
      .trim()
      .split(/\r?\n/);
    expect(selected).toEqual([
      "YandexMusic.exe",
      "Spotify.exe",
      "YandexMusic.exe",
    ]);
  },
);
