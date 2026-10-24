@echo off
rem OpenChrome installer for Windows (Darklight Interactive). Double-click, or run from a terminal.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
set RC=%ERRORLEVEL%
echo.
pause
exit /b %RC%
