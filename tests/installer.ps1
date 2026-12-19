param([switch]$VerifyInstallOnRunner)
$ErrorActionPreference = 'Stop'
$cache = if ($env:ELECTRON_BUILDER_CACHE) { $env:ELECTRON_BUILDER_CACHE } else { Join-Path $env:LOCALAPPDATA 'electron-builder\Cache' }
$compiler = Get-ChildItem -LiteralPath $cache -Recurse -Filter makensis.exe |
  Where-Object { $_.DirectoryName -notmatch '\\Bin$' } |
  Select-Object -First 1
if (!$compiler) { throw 'Build the installer first to populate the electron-builder NSIS cache.' }
& $compiler.FullName /V2 tests\installer.nsi
if ($LASTEXITCODE) { throw 'Cannot compile installer checks.' }
$probe = Start-Process -FilePath '.\dist\installer-test.exe' -WindowStyle Hidden -Wait -PassThru
if ($probe.ExitCode) { throw "Installer decision check failed at case $($probe.ExitCode)" }
Write-Output 'Passed all nine installer decision checks.'
if (!$VerifyInstallOnRunner) { return }

# The integration pass installs only on a disposable GitHub-hosted Windows VM.
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:STUDIO_RUNNER -ne 'github-hosted') {
  throw 'Installation test requires a GitHub-hosted runner.'
}
$folder = Join-Path $env:LOCALAPPDATA 'Programs\Overlay Studio'
$profilePath = Join-Path $env:APPDATA 'Overlay Studio\studio.json'
if ((Test-Path -LiteralPath $folder) -or (Test-Path -LiteralPath $profilePath)) {
  throw 'Expected an empty installation and profile.'
}
$setup = (Resolve-Path '.\release\Overlay-Studio-Setup.exe').Path
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
function Invoke-VerifiedSetup {
  $process = Start-Process -FilePath $setup -ArgumentList '/S','/currentuser' -WindowStyle Hidden -PassThru -Wait
  if ($process.ExitCode) { throw "Installer failed with exit code $($process.ExitCode)" }
  $app = Get-Item -LiteralPath (Join-Path $folder 'Overlay Studio.exe')
  if ($app.VersionInfo.FileVersion -notin @($version, "$version.0")) {
    throw 'Unexpected installed version.'
  }
  if (!(Test-Path -LiteralPath (Join-Path $folder 'Uninstall Overlay Studio.exe'))) { throw 'Uninstaller is missing.' }
}
Invoke-VerifiedSetup
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $profilePath) | Out-Null
Set-Content -LiteralPath $profilePath -Value '{"test":"preserve user settings"}' -Encoding utf8
$hash = (Get-FileHash -LiteralPath $profilePath).Hash
Invoke-VerifiedSetup
if ((Get-FileHash -LiteralPath $profilePath).Hash -ne $hash) { throw 'Profile was modified.' }
Write-Output 'Clean installation, in-place replacement and profile preservation passed.'
