@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Cai dat Quiz-Detective
cd /d "%~dp0"
set "LOG=%~dp0cai-dat.log"
echo Bat dau %DATE% %TIME% > "%LOG%"

echo [1/6] Kiem tra Node.js...
set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>&1
if not errorlevel 1 goto node_ok
echo       Chua co, dang cai Node.js LTS. Bam Yes neu Windows hoi quyen.
winget install --id OpenJS.NodeJS.LTS -e --source winget --accept-source-agreements --accept-package-agreements
where node >nul 2>&1
if errorlevel 1 set "STEP=Cai Node.js" & goto fail
:node_ok
echo Node: >> "%LOG%"
node -v >> "%LOG%" 2>&1

echo [2/6] Kiem tra PostgreSQL o cong 5432...
call :checkport
if not errorlevel 1 goto pg_ok
echo       Chua chay, dang cai PostgreSQL 16, mat vai phut. Bam Yes neu Windows hoi quyen.
winget install --id PostgreSQL.PostgreSQL.16 -e --source winget --accept-source-agreements --accept-package-agreements --override "--mode unattended --unattendedmodeui none --superpassword postgres --serverport 5432"
echo winget postgres exit %ERRORLEVEL% >> "%LOG%"
set /a TRIES=0
:pg_wait
call :checkport
if not errorlevel 1 goto pg_ok
set /a TRIES+=1
if %TRIES% GEQ 20 set "STEP=Cai hoac khoi dong PostgreSQL" & goto fail
ping -n 4 127.0.0.1 >nul
goto pg_wait
:pg_ok
echo PostgreSQL port 5432 OK >> "%LOG%"

echo [3/6] Tao file .env...
if not exist ".env" copy ".env.example" ".env" >nul
if not exist ".env" set "STEP=Tao file .env" & goto fail

echo [4/6] Cai thu vien, mat vai phut...
call npm install >> "%LOG%" 2>&1
if errorlevel 1 set "STEP=npm install" & goto fail
call npm --prefix client install >> "%LOG%" 2>&1
if errorlevel 1 set "STEP=npm install client" & goto fail

echo [5/6] Tao bang du lieu...
call npx prisma db push >> "%LOG%" 2>&1
if errorlevel 1 set "STEP=prisma db push" & goto fail

echo [6/6] Nap du lieu mau...
call npm run db:seed >> "%LOG%" 2>&1
if errorlevel 1 set "STEP=db:seed" & goto fail

echo HOAN TAT >> "%LOG%"
echo.
echo CAI DAT XONG. Dang mo ung dung...
call "%~dp0CHAY.cmd"
exit /b 0

:checkport
powershell -NoProfile -Command "try{$c=New-Object Net.Sockets.TcpClient('127.0.0.1',5432);$c.Close();exit 0}catch{exit 1}"
exit /b %ERRORLEVEL%

:fail
echo LOI: %STEP% >> "%LOG%"
echo.
echo LOI o buoc: %STEP%
echo Chi tiet nam trong file cai-dat.log
pause
exit /b 1
