@echo off
setlocal
cd /d "%~dp0WaffleCord-Phoenix" || exit /b 1
set /p "runtime="<node.path
"%runtime%" capture-status.cjs
if /i not "%~1"=="--check" pause
