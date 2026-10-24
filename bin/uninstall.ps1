<#
.SYNOPSIS
  Removes OpenChrome from Windows (Darklight Interactive, https://www.dlimedia.com/).

.DESCRIPTION
  Unregisters the native messaging host from every browser, deletes the program
  and the unpacked extension, and removes the folder from your user PATH.
  Remove the extension card from chrome://extensions yourself. Logs in
  %LOCALAPPDATA%\openchrome\logs are kept.
  If you installed with OpenChrome-Setup.exe, uninstall from Settings > Apps instead.
#>
param(
  [string]$InstallDir = $(if ($env:OPENCHROME_INSTALL_DIR) { $env:OPENCHROME_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'Programs\OpenChrome' })
)

$ErrorActionPreference = 'Stop'
$exe = Join-Path $InstallDir 'openchrome.exe'

if (Test-Path $exe) {
  & $exe uninstall --browser all | Out-Null
  if ($LASTEXITCODE -ne 0) { Write-Warning 'could not unregister the native messaging host' }
} else {
  Write-Host "No program at $exe"
}

if (Test-Path $InstallDir) {
  try {
    Remove-Item $InstallDir -Recurse -Force
    Write-Host "Removed $InstallDir"
  } catch {
    Write-Warning "Could not remove $InstallDir (close Chrome so the native host exits, then run this again): $($_.Exception.Message)"
  }
}

$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($userPath) {
  $entries = @($userPath -split ';' | Where-Object { $_ -and ($_.TrimEnd('\') -ine $InstallDir.TrimEnd('\')) })
  [Environment]::SetEnvironmentVariable('Path', ($entries -join ';'), 'User')
}

Write-Host 'Finally, remove OpenChrome from chrome://extensions and the "openchrome" entry from your opencode.json.'
