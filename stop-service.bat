@echo off
setlocal enabledelayedexpansion

:: ======================================================
::  formio-renderer - Stop the Service Bundle
::
::  Stops the container. The VOLUMES are left alone, so the
::  published forms and the submissions survive - which is
::  the point of a volume.
::
::  To throw the data away as well, use:
::    stop-service.bat /purge
::
::  Usage:
::    stop-service.bat          - stop the container
::    stop-service.bat /purge   - stop it AND delete the data
:: ======================================================

set "REPO_ROOT=%~dp0"
set "PURGE=0"

:parse_args
if "%~1"=="" goto done_args
if /i "%~1"=="/purge" (
    set PURGE=1
    shift
    goto parse_args
)
echo   WARN  unknown flag: %~1
shift
goto parse_args
:done_args

echo.
echo ======================================================
echo   formio-renderer - Stopping the Service Bundle
echo ======================================================
echo.

cd /d "%REPO_ROOT%"

docker compose down
if errorlevel 1 (
    echo.
    echo   ERROR: the bundle did not stop.
    echo.
    exit /b 1
)

if "!PURGE!"=="1" (
    echo.
    echo   Removing the volumes - the published forms and the
    echo   submissions will be gone.
    docker compose down -v
    if errorlevel 1 (
        echo.
        echo   ERROR: the volumes did not go.
        echo.
        exit /b 1
    )
)

echo.
echo   Done. The data is still there unless you asked for it
echo   to go.
echo.

endlocal
exit /b 0
