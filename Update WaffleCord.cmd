@echo off
setlocal
cd /d "%~dp0WaffleCord-Native" || exit /b 1
set "runtime=node"
if exist "%~dp0..\runtime\node-v26.15.1-win-x64\node.exe" set "runtime=%~dp0..\runtime\node-v26.15.1-win-x64\node.exe"
"%runtime%" update.cjs --install
if errorlevel 1 (
    echo Update did not complete. Your existing client is still available.
    pause
    exit /b 1
)
echo Open WaffleCord from the shortcut after quitting the previous session.
pause
