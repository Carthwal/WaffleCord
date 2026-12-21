param([Parameter(Mandatory)][string]$Payload,[Parameter(Mandatory)][string]$OutputFile)
$ErrorActionPreference = 'Stop'
$archive = (Resolve-Path -LiteralPath $Payload).Path
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$icon = Join-Path (Split-Path -Parent $PSScriptRoot) 'WaffleCord-Phoenix\WaffleCord.ico'
& $compiler /nologo /target:exe /platform:x64 /optimize+ /warnaserror+ /reference:System.Windows.Forms.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll "/win32icon:$icon" "/resource:$archive,release.zip" "/out:$OutputFile" (Join-Path $PSScriptRoot 'Setup.cs')
if ($LASTEXITCODE) { throw 'Setup build failed' }
