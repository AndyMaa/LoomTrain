<#
.SYNOPSIS
  Build standalone LoomTrain-Windows-x64.exe and LoomTrain-Windows-Portable.zip on Windows 10/11.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File platforms\windows\build_windows.ps1
#>
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
$DistDir = Join-Path $RootDir "dist\windows"
$BuildTmp = Join-Path $RootDir "build\windows"

Write-Host "[LoomTrain] Root: $RootDir" -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $DistDir | Out-Null
New-Item -ItemType Directory -Force -Path $BuildTmp | Out-Null

python -m pip install --upgrade pip
if ($LASTEXITCODE -ne 0) { throw "pip upgrade failed with exit code $LASTEXITCODE" }
python -m pip install pillow pywebview pyinstaller
if ($LASTEXITCODE -ne 0) { throw "pip install dependencies failed with exit code $LASTEXITCODE" }

# Use the official LoomTrain .ico icon directly (identical to macOS AppIcon.icns)
$IconPath = Join-Path $ScriptDir "loomtrain.ico"
if (-not (Test-Path $IconPath)) {
    throw "Official icon file not found at $IconPath"
}

$StaticSrc = Join-Path $RootDir "static"
$ServerSrc = Join-Path $RootDir "server.py"
$EntrySrc  = Join-Path $RootDir "platforms\windows\loomtrain_windows.py"

Push-Location $RootDir
try {
    python -m PyInstaller `
        --noconfirm `
        --clean `
        --windowed `
        --onefile `
        --name "LoomTrain-Windows-x64" `
        --icon "$IconPath" `
        --paths "$RootDir" `
        --distpath "$DistDir" `
        --workpath "$BuildTmp\pyinstaller" `
        --specpath "$BuildTmp" `
        --add-data "$StaticSrc;static" `
        --add-data "$ServerSrc;." `
        --hidden-import "server" `
        --hidden-import "PIL.Image" `
        --hidden-import "PIL.ImageOps" `
        --hidden-import "PIL.ImageStat" `
        --hidden-import "webview" `
        "$EntrySrc"
    if ($LASTEXITCODE -ne 0) {
        throw "PyInstaller build failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

$ExePath = Join-Path $DistDir "LoomTrain-Windows-x64.exe"
if (-not (Test-Path $ExePath)) {
    throw "Expected executable not found at $ExePath"
}

# Build portable script package (works even without .exe if Python 3 is installed)
$PortableDir = Join-Path $BuildTmp "LoomTrain-Windows-Portable"
if (Test-Path $PortableDir) { Remove-Item -Recurse -Force $PortableDir }
New-Item -ItemType Directory -Force -Path $PortableDir | Out-Null
Copy-Item -Path (Join-Path $RootDir "server.py") -Destination $PortableDir
Copy-Item -Path (Join-Path $RootDir "static") -Destination (Join-Path $PortableDir "static") -Recurse
Copy-Item -Path (Join-Path $RootDir "platforms\windows") -Destination (Join-Path $PortableDir "platforms\windows") -Recurse
Copy-Item -Path (Join-Path $RootDir "Start_LoomTrain_Windows.bat") -Destination $PortableDir

$PortableZip = Join-Path $DistDir "LoomTrain-Windows-Portable.zip"
if (Test-Path $PortableZip) { Remove-Item -Force $PortableZip }
Compress-Archive -Path "$PortableDir\*" -DestinationPath $PortableZip

Write-Host "[LoomTrain] Built Windows artifacts:" -ForegroundColor Green
Get-ChildItem $DistDir | Format-Table Name, Length
