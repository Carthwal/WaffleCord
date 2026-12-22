@echo off
setlocal
"%~dp0tools\node\node.exe" "%~dp0verify.cjs"
if errorlevel 1 (
  echo Verification failed.
  if "%~1"=="" pause
  exit /b 1
)
if "%~1"=="" pause
exit /b 0
