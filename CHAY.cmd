@echo off
title Quiz-Detective
cd /d "%~dp0"
set "PATH=%PATH%;%ProgramFiles%\nodejs"
echo Dang chay tai http://localhost:5173
echo Dong cua so nay de dung ung dung.
start "" /b powershell -NoProfile -Command "Start-Sleep 8; Start-Process 'http://localhost:5173'"
call npm run dev
pause
