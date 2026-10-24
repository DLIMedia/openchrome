<#
.SYNOPSIS
  Installs OpenChrome on Windows (Darklight Interactive, https://www.dlimedia.com/).

.DESCRIPTION
  Copies openchrome.exe to %LOCALAPPDATA%\Programs\OpenChrome, unpacks the
  Chrome extension to ...\OpenChrome\extension, adds the folder to your user
  PATH, and registers the native messaging host for Chrome, Edge, Brave,
  Chromium and Vivaldi (HKCU). No administrator rights are needed.

  From a clone:   bin\install.cmd   (or: powershell -ExecutionPolicy Bypass -File bin\install.ps1)
  Without a clone (PowerShell):
    irm https://github.com/DLIMedia/openchrome/raw/main/bin/install.ps1 | iex

.PARAMETER InstallDir
  Install folder. Default: %LOCALAPPDATA%\Programs\OpenChrome (or $env:OPENCHROME_INSTALL_DIR).
.PARAMETER Ref
  Branch or tag to download when not running from a clone. Default: main (or $env:OPENCHROME_REF).
.PARAMETER Browser
  Passed to "openchrome install --browser". Default: all.
.PARAMETER ExtensionId
  Extra extension IDs the native host should accept (comma separated).
#>
param(
  [string]$InstallDir = $(if ($env:OPENCHROME_INSTALL_DIR) { $env:OPENCHROME_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'Programs\OpenChrome' }),
  [string]$Ref = $(if ($env:OPENCHROME_REF) { $env:OPENCHROME_REF } else { 'main' }),
  [string]$Browser = 'all',
  [string]$ExtensionId = ''
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

# throw, not exit: under "irm ... | iex" an exit would close the user's PowerShell window.
function Fail([string]$Message) { throw "openchrome install: $Message" }

$cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
switch ($cpu) {
  'AMD64' { $arch = 'amd64' }
  'ARM64' { $arch = 'arm64' }
  default { Fail "unsupported CPU architecture '$cpu' (supported: x64, ARM64)" }
}

$baseUrl = if ($env:OPENCHROME_BASE_URL) { $env:OPENCHROME_BASE_URL } else { "https://github.com/DLIMedia/openchrome/raw/$Ref" }
$exeRel = "bin/windows-$arch/openchrome.exe"
$zipRel = 'bin/openchrome-extension.zip'

$tmp = Join-Path ([IO.Path]::GetTempPath()) ("openchrome-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null

function Test-LfsPointer([string]$Path) {
  $head = [IO.File]::ReadAllBytes($Path) | Select-Object -First 40
  return ([Text.Encoding]::ASCII.GetString([byte[]]$head)).StartsWith('version https://git-lfs')
}

try {
  # Use the files next to this script when it runs from a clone; otherwise download.
  $root = if ($PSScriptRoot) { Split-Path -Parent $PSScriptRoot } else { $null }
  if ($root -and (Test-Path (Join-Path $root $exeRel)) -and (Test-Path (Join-Path $root 'SHA256SUMS'))) {
    if (Test-LfsPointer (Join-Path $root $exeRel)) {
      Fail "$exeRel is a Git LFS pointer. Run 'git lfs install' and 'git lfs pull' in the clone, or use the irm one-liner."
    }
    $version = if (Test-Path (Join-Path $root 'VERSION')) { (Get-Content (Join-Path $root 'VERSION') -Raw).Trim() } else { '' }
    Write-Host "Installing OpenChrome $version from $root"
    Copy-Item (Join-Path $root 'SHA256SUMS') (Join-Path $tmp 'SHA256SUMS')
    Copy-Item (Join-Path $root $exeRel) (Join-Path $tmp 'openchrome.exe')
    Copy-Item (Join-Path $root $zipRel) (Join-Path $tmp 'extension.zip')
  } else {
    Write-Host "Downloading OpenChrome ($Ref) from $baseUrl"
    Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/SHA256SUMS" -OutFile (Join-Path $tmp 'SHA256SUMS')
    Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/$exeRel" -OutFile (Join-Path $tmp 'openchrome.exe')
    Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/$zipRel" -OutFile (Join-Path $tmp 'extension.zip')
  }

  $sums = @{}
  foreach ($line in Get-Content (Join-Path $tmp 'SHA256SUMS')) {
    $parts = $line -split '\s+', 2
    if ($parts.Count -eq 2) { $sums[$parts[1].TrimStart('*')] = $parts[0].ToLower() }
  }
  foreach ($pair in @(@('openchrome.exe', $exeRel), @('extension.zip', $zipRel))) {
    $want = $sums[$pair[1]]
    if (-not $want) { Fail "no checksum for $($pair[1]) in SHA256SUMS" }
    $got = (Get-FileHash -Algorithm SHA256 (Join-Path $tmp $pair[0])).Hash.ToLower()
    if ($want -ne $got) { Fail "checksum mismatch for $($pair[1]) (download corrupted or incomplete)" }
  }

  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
  $exe = Join-Path $InstallDir 'openchrome.exe'
  # A running native host keeps openchrome.exe locked; Windows still allows renaming it.
  $old = Join-Path $InstallDir 'openchrome.old.exe'
  if (Test-Path $old) { Remove-Item $old -Force -ErrorAction SilentlyContinue }
  if (Test-Path $exe) { Move-Item $exe $old -Force }
  Copy-Item (Join-Path $tmp 'openchrome.exe') $exe
  if (Test-Path $old) { Remove-Item $old -Force -ErrorAction SilentlyContinue }

  $extDir = Join-Path $InstallDir 'extension'
  if (Test-Path $extDir) { Remove-Item $extDir -Recurse -Force }
  Expand-Archive -Path (Join-Path $tmp 'extension.zip') -DestinationPath $extDir -Force
  if (-not (Test-Path (Join-Path $extDir 'manifest.json'))) { Fail 'the extension archive has no manifest.json' }

  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $entries = @($userPath -split ';' | Where-Object { $_ })
  if (-not ($entries | Where-Object { $_.TrimEnd('\') -ieq $InstallDir.TrimEnd('\') })) {
    [Environment]::SetEnvironmentVariable('Path', (($entries + $InstallDir) -join ';'), 'User')
    $env:Path = "$env:Path;$InstallDir"
    $pathNote = "  Added $InstallDir to your user PATH (open a new terminal to use 'openchrome')."
  } else {
    $pathNote = ''
  }

  $installArgs = @('install', '--browser', $Browser)
  if ($ExtensionId) { $installArgs += @('--extension-id', $ExtensionId) }
  & $exe @installArgs | Out-Null
  if ($LASTEXITCODE -ne 0) { Fail "registering the native messaging host failed; run: `"$exe`" install" }

  $installed = (& $exe version).Trim()
  $exeJson = $exe.Replace('\', '\\')
  Write-Host ""
  Write-Host "Installed OpenChrome $installed" -ForegroundColor Green
  Write-Host "  program:   $exe"
  Write-Host "  extension: $extDir"
  if ($pathNote) { Write-Host $pathNote }
  Write-Host @"

Next steps
  1. Chrome: open chrome://extensions, turn on Developer mode, click
     "Load unpacked" and choose:
       $extDir
     (Already loaded? Click the reload icon on the OpenChrome card instead.)
  2. Check the connection:
       "$exe" doctor
  3. Connect OpenCode: add this to opencode.json (global or per project):
       {
         "`$schema": "https://opencode.ai/config.json",
         "mcp": {
           "servers": {
             "openchrome": { "type": "local", "command": ["$exeJson", "mcp"] }
           }
         }
       }

Full documentation: https://github.com/DLIMedia/openchrome#readme
"@
} finally {
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
