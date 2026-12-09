@echo off
setlocal enabledelayedexpansion

:: ======================================================
::  formio-renderer - Dev Server Start
::
::  Serves BOTH entry points from one dev server:
::    /            the renderer demo (what a form looks
::                 like to someone filling it in)
::    /studio.html the studio (the management interface)
::
::  1. Resolves the dev port: /port flag > .dev-port file
::     > 5196 default. The .dev-port file is the
::     project-local mirror of the workspace-wide
::     .dev-ports.json registry at E:\GitHub\
::     .dev-ports.json - the registry is the source of
::     truth; the file is a one-line convenience so this
::     .bat can read it without a JSON parser.
::  2. Installs root deps if node_modules is missing.
::  3. Stops anything already listening on the port, so
::     "start" is idempotent rather than failing on a
::     port clash.
::  4. Starts the Vite dev server on the resolved port.
::
::  No build step. Vite compiles the TypeScript as it
::  serves it, so a source edit is live on the next
::  reload. The build (npm run build:lib) is only
::  needed for the published-document and standalone
::  export scripts, which read dist/ from Node.
;;
::  Usage:
::    start.bat              - install (if needed) + dev
::    start.bat /port 8080   - override the port
::    start.bat /background  - open a new window, return
:: ======================================================

set "REPO_ROOT=%~dp0"
set "PORT_FILE=%REPO_ROOT%.dev-port"
set "DEFAULT_PORT=5196"
set "PORT="
set "PORT_SOURCE=default"
set "BACKGROUND=0"

:: - Resolve the port -----------------------------------------
if exist "%PORT_FILE%" (
    set /p PORT=<"%PORT_FILE%"
    if "!PORT!"=="" (
        set PORT=%DEFAULT_PORT%
    ) else (
        set "PORT_SOURCE=.dev-port"
    )
) else (
    set PORT=%DEFAULT_PORT%
)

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
if /i "%~1"=="/background" (
    set BACKGROUND=1
    shift
    goto parse_args
)
echo   WARN  unknown flag: %~1
shift
goto parse_args
:done_args

echo.
echo ======================================================
echo   formio-renderer - Starting Dev Server
echo   Port: !PORT!  (from !PORT_SOURCE!)
echo ======================================================
echo.

:: - Step 1: install root deps if needed -----------------------
echo [1/3] Checking root dependencies...
if not exist "%REPO_ROOT%node_modules" (
    echo        Installing, first run...
    cd /d "%REPO_ROOT%"
    call npm install --no-audit --no-fund --loglevel=error
    if errorlevel 1 (
        echo.
        echo   ERROR: npm install failed.
        echo.
        exit /b 1
    )
) else (
    echo        OK - already installed
)

:: - Step 2: clear the port ------------------------------------
echo.
echo [2/3] Clearing port !PORT!...
REM The stop script is called with "call" so it returns here
REM instead of transferring control. It exits 0 whether or
REM not it found something, so there is nothing to branch on.
call "%REPO_ROOT%stop.bat" /port !PORT! >nul 2>&1
echo        Done.

:: - Step 3: start Vite ----------------------------------------
echo.
echo [3/3] Starting Vite dev server on port !PORT!...
echo.
echo   Renderer demo  http://localhost:!PORT!/
echo   The studio    http://localhost:!PORT!/studio.html
echo.

cd /d "%REPO_ROOT%"

if "!BACKGROUND!"=="1" (
    echo   Starting in a new window. Close it, or run stop.bat.
    echo.
    start "formio-renderer dev" cmd /k "npx vite --port !PORT! --strictPort --host 127.0.0.1"
    endlocal
    exit /b 0
)

call npx vite --port !PORT! --strictPort --host 127.0.0.1

endlocal
