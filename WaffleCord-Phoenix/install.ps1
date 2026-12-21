param([switch]$DownloadRuntime,[string]$BundledRuntime)
$ErrorActionPreference='Stop'
$version='2.0.101989'
$source=Join-Path $env:LOCALAPPDATA "Discord\phoenix-$version"
$dest=Join-Path $PSScriptRoot "dist\phoenix-$version"
$files=@{
  'Discord.exe'='12419BC30B7ED74ED5D02DBBF6DA0A9AE6DF7266C8D2153A9C93F461B2737085'
  'discord_media_core.dll'='C824286D137B1337EF6012F5834D6629CEB762D4E3F1FFE3FDC4BDC910D559EF'
  'discord_media.exe'='334A9EC1FD1C466939C56903B41A8BC4CC6D0F7A437CB121688FBEA2B329C764'
}
$node=(Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$dist=Split-Path -Parent $dest
New-Item -ItemType Directory -Path $dist -Force | Out-Null
foreach($location in @($dist,$dest)){
    if((Test-Path -LiteralPath $location) -and ((Get-Item -LiteralPath $location).Attributes -band [IO.FileAttributes]::ReparsePoint)){
        throw "Unexpected link at $location"
    }
}
if(!(Test-Path -LiteralPath $dest)){
    $staging=Join-Path $dist ("stage-"+[guid]::NewGuid())
    if($BundledRuntime){
        & $node (Join-Path $PSScriptRoot 'fetch-runtime.cjs') $staging $BundledRuntime
        if($LASTEXITCODE -ne 0){throw 'Bundled Phoenix runtime extraction failed'}
        $source=$staging
    } elseif($DownloadRuntime -or !(Test-Path -LiteralPath $source)){
        & $node (Join-Path $PSScriptRoot 'fetch-runtime.cjs') $staging
        if($LASTEXITCODE -ne 0){throw 'Phoenix runtime download failed'}
        $source=$staging
    }
    if((Get-Item -LiteralPath $source).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Unexpected Phoenix source link'}
    if(Get-ChildItem -LiteralPath $source -Recurse -Attributes ReparsePoint){throw 'Unexpected link in Phoenix installation'}
    foreach($name in $files.Keys){
        $inputFile=Join-Path $source $name
        if((Get-FileHash -LiteralPath $inputFile).Hash -ne $files[$name]){throw "Unexpected version of $name"}
        # The offline release already pins the complete signed archive and verifies its files.
        if(!$BundledRuntime){
            $signature=Get-AuthenticodeSignature -LiteralPath $inputFile
            if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.GetNameInfo('SimpleName',$false) -ne 'Discord Inc.'){throw "Unexpected publisher for $name"}
        }
    }
    if($source -ne $staging){Copy-Item -LiteralPath $source -Destination $staging -Recurse}
    foreach($name in $files.Keys){
        if((Get-FileHash -LiteralPath (Join-Path $staging $name)).Hash -ne $files[$name]){throw "Copy verification failed for $name"}
    }
    Rename-Item -LiteralPath $staging -NewName "phoenix-$version"
}
if(Get-ChildItem -LiteralPath $dest -Recurse -Attributes ReparsePoint){throw 'Unexpected link in WaffleCord installation'}
& $node (Join-Path $PSScriptRoot 'stereo.cjs')
if($LASTEXITCODE -ne 0){throw 'Phoenix stereo verification failed'}
& $node (Join-Path $PSScriptRoot 'start.cjs') --check
if($LASTEXITCODE -ne 0){throw 'Phoenix startup check failed'}

$launcher=Join-Path $PSScriptRoot 'WaffleCord.exe'
$icon=Join-Path $PSScriptRoot 'WaffleCord.ico'
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $compiler /nologo /target:winexe /optimize+ /warnaserror+ "/win32icon:$icon" "/out:$launcher" (Join-Path $PSScriptRoot 'Launcher.cs')
if($LASTEXITCODE -ne 0){throw 'Launcher build failed'}
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'node.path'),$node)
$shell=New-Object -ComObject WScript.Shell
foreach($name in @('WaffleCord Phoenix','Choose WaffleCord')){
    $file=Join-Path (Split-Path -Parent $PSScriptRoot) "$name.lnk"
    $shortcut=$shell.CreateShortcut($file)
    $shortcut.TargetPath=$launcher
    $shortcut.Arguments=if($name -eq 'WaffleCord Phoenix'){'--phoenix'}else{''}
    $shortcut.WorkingDirectory=$PSScriptRoot
    $shortcut.IconLocation="$icon,0"
    $shortcut.Save()
    if($shell.CreateShortcut($file).TargetPath -ne $launcher){throw "Shortcut failed at $file"}
}
Write-Output "Installed WaffleCord Phoenix $version at $dest"
