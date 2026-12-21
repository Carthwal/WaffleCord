param([Parameter(Mandatory)][ValidateSet('Legacy','Phoenix')][string]$Edition)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$appRoot = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path (Split-Path -Parent $appRoot) 'runtime'
$nodeVersion = '26.15.1'
$nodeFolder = "node-v$nodeVersion-win-x64"
$nodeDir = Join-Path $runtime $nodeFolder
$node = Join-Path $nodeDir 'node.exe'

New-Item -ItemType Directory -Force -Path $runtime | Out-Null
if (!(Test-Path -LiteralPath $node)) {
    Write-Host "Unpacking portable Node.js $nodeVersion"
    $file = Join-Path $PSScriptRoot "tools\$nodeFolder.zip"
    $expected = 'D2547F11D5F9B9D227C73AE32CE7C47EA9ACFDF1FE77421268909C5E0C37DE1E'
    if ((Get-FileHash -LiteralPath $file).Hash -ne $expected) { throw 'Node.js SHA-256 mismatch' }
    $pending = Join-Path $runtime ([guid]::NewGuid().ToString('N'))
    Expand-Archive -LiteralPath $file -DestinationPath $pending
    Move-Item -LiteralPath (Join-Path $pending $nodeFolder) -Destination $nodeDir
    [IO.Directory]::Delete($pending)
}
$env:Path = "$nodeDir;$env:Path"
& $node --version
if ($LASTEXITCODE) { throw 'Private Node.js startup failed' }

$native = Join-Path $appRoot 'WaffleCord-Native'
$bundle = Join-Path $PSScriptRoot 'tools\phoenix-2.0.101989.full.distro'
if ($Edition -eq 'Phoenix') {
    if (!(Test-Path -LiteralPath $bundle)) { throw 'Bundled Phoenix runtime is missing' }
    & (Join-Path $appRoot 'WaffleCord-Phoenix\install.ps1') -BundledRuntime $bundle
} else {
    $pnpm = Join-Path $PSScriptRoot 'tools\pnpm\pnpm.exe'
    Push-Location $native
    try {
        & $pnpm install --frozen-lockfile
        if ($LASTEXITCODE) { throw 'Legacy dependency installation failed' }
        & $node update.cjs --install
        if ($LASTEXITCODE) { throw 'Legacy desktop setup failed' }
    } finally { Pop-Location }
}
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'WaffleCord'
New-Item -ItemType Directory -Force -Path $menu | Out-Null
foreach ($name in @('WaffleCord.lnk', 'WaffleCord Phoenix.lnk', 'Choose WaffleCord.lnk')) {
    $link = Join-Path $appRoot $name
    if (Test-Path -LiteralPath $link) { Copy-Item -LiteralPath $link -Destination $menu -Force }
}
Write-Host "Installed $Edition. Open WaffleCord from the Start menu or $appRoot."
