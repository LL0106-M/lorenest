$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$extensionSource = Join-Path $projectRoot 'browser-extension\*'
$extensionArchive = Join-Path $projectRoot 'web\assets\lorenest-clipper.zip'
Compress-Archive -Path $extensionSource -DestinationPath $extensionArchive -Force
Write-Output 'Extension download package updated.'
