@echo off
setlocal enabledelayedexpansion

:: ======================================================
::  formio-renderer - Stop Dev Server
::
::  Kills the process listening on the port assigned in
::  the project's .dev-port file (one-line text). By
::  default 5196. Override with /port.
::
::  The kill is SCOPED TO THE PORT on purpose. A stop
::  script that killed "every node.exe" would be able to
::  take down unrelated projects sharing this machine.
::
::  Usage:
::    stop.bat              - stop the port from .dev-port
::    stop.bat /port 8080   - stop a custom port
:: ======================================================

set "REPO_ROOT=%~dp0"
set "PORT_FILE=%REPO_ROOT%.dev-port"
set "DEFAULT_PORT=5196"
set "PORT="
set "PORT_SOURCE=default"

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
echo   WARN  unknown flag: %~1
shift
goto parse_args
:done_args

echo.
echo ======================================================
echo   formio-renderer - Stopping Dev Server
echo   Port: !PORT!  (from !PORT_SOURCE!)
echo ======================================================
echo.

REM Prefer the project's own Node stopper. It is the same code
REM "npm run stop" uses, it walks the process tree so a
REM vite child dies with its npm parent, and it refuses to
REM act on a port that nothing is listening on.
where node >NUL 2>&1
if not errorlevel 1 (
    call node "%REPO_ROOT%scripts\stop.cjs" !PORT!
    echo.
    echo   Done.
    endlocal
    exit /b %ERRORLEVEL%
)

REM - Pure-batch fallback (no Node on PATH) -------------------
call :kill_port !PORT!

echo.
echo   Done.
endlocal
exit /b 0

:kill_port
REM Find PIDs listening on %~1 and taskkill them.
REM Two-stage filter: first get all LISTENING rows, then
REM per-line match for the port. The two-stage approach is
REM needed because findstr /c:"X Y" treats "Y" as a filename.
set "_port=%~1"
set "_killed=0"

for /f "tokens=2,5" %%A in ('netstat -ano ^| findstr LISTENING ^| findstr /R ":%_port% "') do (
    set "_pid=%%B"
    if defined _pid (
        if not "!_pid!"=="0" (
            taskkill /F /T /PID !_pid! >nul 2>&1
            if not errorlevel 1 (
                echo   STOP  Port %_port!  (PID !_pid!, local=%%A)
                set _killed=1
            )
        )
    )
)

if "!_killed!"=="0" (
    echo   SKIP  Port %_port!  (nothing listening)
)
goto :eof
