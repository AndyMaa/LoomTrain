@echo off
setlocal EnableExtensions
chcp 65001 >nul
title LoomTrain - Visual AI Model Training Studio

set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..\..") do set "ROOT_DIR=%%~fI"
if not exist "%ROOT_DIR%\server.py" set "ROOT_DIR=%SCRIPT_DIR%"

set "PY_CMD="
where py >nul 2>&1 && set "PY_CMD=py -3"
if "%PY_CMD%"=="" (
    where python >nul 2>&1 && set "PY_CMD=python"
)

if "%PY_CMD%"=="" (
    echo [LoomTrain] Python 3.10+ not found. Please install Python 3 from https://www.python.org/downloads/windows/
    echo Make sure "Add Python to PATH" is checked during installation.
    pause
    exit /b 1
)

%PY_CMD% -c "import PIL" >nul 2>&1
if errorlevel 1 (
    echo [LoomTrain] Installing Pillow for image dataset processing...
    %PY_CMD% -m pip install --user --quiet pillow
)

echo [LoomTrain] Launching LoomTrain Studio...
%PY_CMD% "%ROOT_DIR%\platforms\windows\loomtrain_windows.py" %*
endlocal
