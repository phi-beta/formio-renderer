@echo off
setlocal enabledelayedexpansion

:: ======================================================
::  formio-renderer - Service Bundle Start
::
::  Brings up the SERVICE in a container: the studio,
::  the published forms and the submissions, in one
::  command. This is the local-first bundle - it runs on
::  this machine and is not reachable from outside it.
::
::  For the dev server (Vite, live reload) use start.bat.
::  For a service without Docker use:
::    npm run build:lib && npm run serve
::
::  1. Checks Docker is running and answering.
::  2. Builds the image if it is not there.
::  3. Starts the bundle.
::
::  Usage:
::    start-service.bat              - build (if needed) + start
::    start-service.bat /rebuild     - force the image to rebuild
::    start-service.bat /background  - return once it is up
:: ======================================================

set "REPO_ROOT=%~dp0"
set "DEFAULT_PORT=8080"
set "PORT="
set "PORT_SOURCE=default"
set "REBUILD=0"
set "BACKGROUND=0"

:: - Parse the flags --------------------------------------------
:parse_args
if "%~1"=="" goto done_args
if /i "%~1"=="/port" (
    if not "%~2"=="" (
        set PORT=%~2
        set "PORT_SOURCE=/port flag"
        shift
        shift
        goto parse_args
    )
)
if /i "%~1"=="/rebuild" (
    set REBUILD=1
    shift
    goto parse_args
)
if /i "%~1"=="/background" (
    set BACKGROUND=1
    shift
    goto parse_args
)
echo   WARN  unknown flag: %~1
shift
goto parse_args
:done_args

if "!PORT!"=="" set PORT=%DEFAULT_PORT%

echo.
echo ======================================================
echo   formio-renderer - Starting the Service Bundle
echo   Port: !PORT!  (from !PORT_SOURCE!)
echo ======================================================
echo.

:: - Step 1: Docker must be there --------------------------------
echo [1/3] Checking Docker...
docker version >nul 2>&1
if errorlevel 1 (
    echo.
    echo   ERROR: Docker is not running.
    echo.
    echo   Start Docker Desktop, then run this again.
    echo.
    exit /b 1
)
echo        OK - Docker is answering.

:: - Step 2: the image -------------------------------------------
echo.
echo [2/3] Preparing the image...
if "!REBUILD!"=="1" (
    echo        Rebuilding from scratch - no cache. This takes
    echo        a minute or two.
    docker compose build --no-cache
) else (
    echo        Building - the cached layers are reused.
    docker compose build
)
if errorlevel 1 (
    echo.
    echo   ERROR: the image did not build.
    echo.
    exit /b 1
)

:: - Step 3: start -----------------------------------------------
echo.
echo [3/3] Starting the bundle...
cd /d "%REPO_ROOT%"
docker compose up -d
if errorlevel 1 (
    echo.
    echo   ERROR: the bundle did not start.
    echo.
    exit /b 1
)

echo.
echo   The studio    http://localhost:!PORT!/
echo   Published    http://localhost:!PORT!/f/^<slug^>/
echo.
echo   Stop it with stop-service.bat
echo.

endlocal
exit /b 0
